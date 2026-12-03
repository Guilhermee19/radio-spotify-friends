// App de PC: abre o servidor do Radio Friends numa janela nativa e acrescenta
// o que a web nÃ£o tem: Ã­cone na bandeja, atalhos globais e instÃ¢ncia Ãºnica.
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, WindowEvent,
};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

/// Chama a ponte `window.__radioFriends` que a pÃ¡gina expÃµe (web/src/lib/media.ts).
fn page(app: &AppHandle, action: &str) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.eval(&format!("window.__radioFriends && window.__radioFriends.{action}()"));
    }
}

fn show(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn tray(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "show", "Abrir Radio Friends", true, Some("Ctrl+Alt+R"))?;
    let toggle = MenuItem::with_id(app, "toggle", "Ouvir / parar", true, Some("Ctrl+Alt+P"))?;
    let skip = MenuItem::with_id(app, "skip", "Votar para pular", true, Some("Ctrl+Alt+Right"))?;
    let quit = MenuItem::with_id(app, "quit", "Sair", true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[
            &open,
            &PredefinedMenuItem::separator(app)?,
            &toggle,
            &skip,
            &PredefinedMenuItem::separator(app)?,
            &quit,
        ],
    )?;

    let mut builder = TrayIconBuilder::with_id("main")
        .tooltip("Radio Friends")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => show(app),
            "toggle" => page(app, "toggle"),
            "skip" => page(app, "skip"),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let ctrl_alt = Some(Modifiers::CONTROL | Modifiers::ALT);
    let toggle = Shortcut::new(ctrl_alt, Code::KeyP);
    let skip = Shortcut::new(ctrl_alt, Code::ArrowRight);
    let open = Shortcut::new(ctrl_alt, Code::KeyR);

    tauri::Builder::default()
        // Abrir o app de novo sÃ³ traz a janela que jÃ¡ estÃ¡ aberta.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| show(app)))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, shortcut, event| {
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }
                    if shortcut == &toggle {
                        page(app, "toggle");
                    } else if shortcut == &skip {
                        page(app, "skip");
                    } else if shortcut == &open {
                        show(app);
                    }
                })
                .build(),
        )
        .setup(move |app| {
            for shortcut in [toggle, skip, open] {
                // Outro programa jÃ¡ usa o atalho: segue sem ele em vez de nÃ£o abrir.
                if let Err(e) = app.global_shortcut().register(shortcut) {
                    eprintln!("[atalhos] nÃ£o consegui registrar {shortcut:?}: {e}");
                }
            }
            tray(app.handle())?;
            Ok(())
        })
        // Fechar a janela deixa o app na bandeja, tocando. Para sair: bandeja > Sair.
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o Radio Friends");
}
