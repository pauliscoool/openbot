; OpenBot Windows installer.
; Do not use electron-builder's nsProcess FindProcess("OpenBot.exe"): it also
; matches this installer (OpenBot-Setup-*.exe) and deadlocks with
; "OpenBot cannot be closed". taskkill /IM OpenBot.exe is an exact name match.

!macro customCheckAppRunning
  DetailPrint "Closing OpenBot..."
  nsExec::ExecToLog 'taskkill /F /IM OpenBot.exe /T'
  Pop $0
  IfFileExists "$LOCALAPPDATA\Programs\OpenBot\resources\pgsql\bin\pg_ctl.exe" 0 +3
    nsExec::ExecToLog '"$LOCALAPPDATA\Programs\OpenBot\resources\pgsql\bin\pg_ctl.exe" stop -m fast -D "$APPDATA\OpenBot\pgdata"'
    Pop $0
  Sleep 1200
!macroend

!macro customUnCheckAppRunning
  !insertmacro customCheckAppRunning
!macroend
