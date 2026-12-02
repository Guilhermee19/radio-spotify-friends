@echo off
setlocal EnableExtensions
chcp 65001 >nul
title Radio Friends - local
cd /d "%~dp0"
set "ROOT=%~dp0"

set "SERVER_PORT=4000"
set "WEB_PORT=5173"
set "WEB_URL=http://127.0.0.1:%WEB_PORT%"

echo.
echo  ==========================================
echo    Radio Friends - rodando local (web)
echo  ==========================================
echo.

rem ---------- 1. Node ----------
where node >nul 2>nul
if errorlevel 1 (
  echo  [ERRO] Node.js nao encontrado. Instale a versao LTS:
  echo         winget install OpenJS.NodeJS.LTS
  goto :fim_erro
)
for /f "tokens=1 delims=v." %%v in ('node --version') do set "NODE_MAJOR=%%v"
if %NODE_MAJOR% LSS 20 (
  echo  [ERRO] Precisa do Node 20 ou mais novo. Voce tem:
  node --version
  goto :fim_erro
)
echo  [ok] Node
node --version

rem ---------- 2. server\.env ----------
if not exist "server\.env" (
  copy "server\.env.example" "server\.env" >nul
  echo.
  echo  [!] Criei o server\.env a partir do modelo.
  echo      Preencha SPOTIFY_CLIENT_ID e SPOTIFY_CLIENT_SECRET com os dados
  echo      do seu app em https://developer.spotify.com/dashboard
  echo      e rode este arquivo de novo.
  echo.
  start "" notepad "server\.env"
  goto :fim_erro
)
findstr /r /c:"^SPOTIFY_CLIENT_ID=." "server\.env" >nul || goto :sem_credenciais
findstr /r /c:"^SPOTIFY_CLIENT_SECRET=." "server\.env" >nul || goto :sem_credenciais
echo  [ok] server\.env com as credenciais do Spotify

rem ---------- 3. Portas livres ----------
call :porta_livre %SERVER_PORT% servidor || goto :fim_erro
call :porta_livre %WEB_PORT% front || goto :fim_erro
echo  [ok] Portas %SERVER_PORT% e %WEB_PORT% livres

rem ---------- 4. Dependencias ----------
call :instalar server || goto :fim_erro
call :instalar web || goto :fim_erro

rem ---------- 5. Testes do servidor (se existirem) ----------
findstr /c:"\"test\"" "server\package.json" >nul
if not errorlevel 1 (
  echo.
  echo  Rodando os testes do servidor...
  pushd server
  call npm test --silent >"%TEMP%\radio-friends-testes.log" 2>&1
  if errorlevel 1 (
    echo  [!] Algum teste falhou. Detalhes em %TEMP%\radio-friends-testes.log
    echo      O app vai subir mesmo assim.
  ) else (
    echo  [ok] Testes passaram
  )
  popd
)

rem ---------- 6. Sobe servidor e front ----------
echo.
echo  Subindo o servidor em http://127.0.0.1:%SERVER_PORT% ...
call :subir servidor server SERVER_PID
echo  Subindo o front em %WEB_URL% ...
call :subir front web WEB_PID

call :esperar %SERVER_PORT% || (echo  [ERRO] O servidor nao subiu. Veja a janela "Radio Friends - servidor". & goto :parar)
call :esperar %WEB_PORT% || (echo  [ERRO] O front nao subiu. Veja a janela "Radio Friends - front". & goto :parar)

start "" "%WEB_URL%"

echo.
echo  ==========================================
echo    Tudo no ar: %WEB_URL%
echo  ==========================================
echo.
echo  Dicas para testar:
echo   - Use 127.0.0.1, nao localhost (o login do Spotify exige).
echo   - Para simular um amigo, abra outro perfil do Chrome ou uma janela
echo     anonima e entre com outra conta Spotify cadastrada no painel.
echo   - Os dados locais ficam em server\data\db.json.
echo.
echo  Pressione qualquer tecla nesta janela para PARAR tudo.
pause >nul

:parar
echo.
echo  Parando servidor e front...
rem Encerra a janela de cada um junto com tudo que ela abriu (npm, node).
if defined SERVER_PID taskkill /pid %SERVER_PID% /t /f >nul 2>nul
if defined WEB_PID taskkill /pid %WEB_PID% /t /f >nul 2>nul
rem Garantia: as portas estavam livres no início, então o que ouvir nelas agora é nosso.
call :liberar_porta %SERVER_PORT%
call :liberar_porta %WEB_PORT%
echo  Pronto.
timeout /t 2 >nul
exit /b 0

rem ================= funcoes =================

:sem_credenciais
echo.
echo  [ERRO] SPOTIFY_CLIENT_ID ou SPOTIFY_CLIENT_SECRET estao vazios no server\.env.
echo         Pegue os dois no seu app em https://developer.spotify.com/dashboard
echo         e confira se o Redirect URI cadastrado la e:
echo         http://127.0.0.1:%SERVER_PORT%/auth/callback
start "" notepad "server\.env"
goto :fim_erro

:porta_livre
netstat -ano | findstr /r /c:":%1 .*LISTENING" >nul
if not errorlevel 1 (
  echo  [ERRO] A porta %1 do %2 ja esta em uso. Feche o que estiver usando
  echo         ^(pode ser uma execucao anterior deste script^) e tente de novo.
  exit /b 1
)
exit /b 0

:instalar
if exist "%1\node_modules" (
  echo  [ok] Dependencias de %1
  exit /b 0
)
echo  Instalando dependencias de %1 ^(so na primeira vez^)...
pushd %1
call npm install --no-fund --no-audit
set "ERR=%errorlevel%"
popd
if not "%ERR%"=="0" (
  echo  [ERRO] npm install falhou em %1.
  exit /b 1
)
exit /b 0

:subir
rem Abre "npm run dev" numa janela propria e guarda o PID dela em %3 para poder parar depois.
rem (Pelo titulo nao da: no Windows 11 as janelas ficam dentro do Windows Terminal.)
for /f "usebackq delims=" %%p in (`powershell -NoProfile -Command "(Start-Process cmd -ArgumentList '/k','title Radio Friends - %1 && npm run dev' -WorkingDirectory '%ROOT%%2' -PassThru).Id"`) do set "%3=%%p"
exit /b 0

:liberar_porta
for /f "tokens=5" %%p in ('netstat -ano ^| findstr /r /c:":%1 .*LISTENING"') do taskkill /pid %%p /t /f >nul 2>nul
exit /b 0

:esperar
powershell -NoProfile -Command "for($i=0;$i -lt 60;$i++){try{(New-Object Net.Sockets.TcpClient('127.0.0.1',%1)).Close();exit 0}catch{Start-Sleep -Milliseconds 500}};exit 1"
exit /b %errorlevel%

:fim_erro
echo.
pause
exit /b 1
