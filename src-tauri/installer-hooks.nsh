!define SYNC_RULE 'netsh advfirewall firewall add rule name="Moku Sync" dir=in action=allow program="$INSTDIR\tsunagu.exe" enable=yes profile=any remoteip=localsubnet'

!macro NSIS_HOOK_PREINSTALL
  nsExec::Exec 'taskkill /F /IM tsunagu.exe /T'
  Pop $0
  nsExec::Exec 'taskkill /F /IM Moku.exe /T'
  Pop $0
  Sleep 500
!macroend

; Lets paired devices on the same network reach sync without Windows asking later; updates and silent installs skip it.
!macro NSIS_HOOK_POSTINSTALL
  nsExec::Exec 'netsh advfirewall firewall show rule name="Moku Sync"'
  Pop $0
  ${If} $0 != 0
  ${AndIfNot} ${Silent}
  ${AndIf} $PassiveMode != 1
  ${AndIf} $UpdateMode != 1
    ExecShellWait "runas" "cmd.exe" '/c ${SYNC_RULE} protocol=TCP localport=6008 && ${SYNC_RULE} protocol=UDP localport=5353' SW_HIDE
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  nsExec::Exec 'taskkill /F /IM tsunagu.exe /T'
  Pop $0
  nsExec::Exec 'taskkill /F /IM Moku.exe /T'
  Pop $0
  Sleep 500
  nsExec::Exec 'netsh advfirewall firewall show rule name="Moku Sync"'
  Pop $0
  ${If} $0 = 0
  ${AndIf} $UpdateMode != 1
    ExecShellWait "runas" "netsh" 'advfirewall firewall delete rule name="Moku Sync"' SW_HIDE
  ${EndIf}
!macroend
