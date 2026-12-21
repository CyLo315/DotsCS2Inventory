; DotsSkinSync installer hooks.
; Versions up to 1.1 were called DotsCS2Inventory and installed to their own folder. After installing
; DotsSkinSync, remove that old copy so only one app remains. The silent uninstall keeps the user's data
; (%APPDATA%\com.dots.cs2inventory and the saved API keys), which the renamed app keeps using.
!macro NSIS_HOOK_POSTINSTALL
  IfFileExists "$LOCALAPPDATA\DotsCS2Inventory\uninstall.exe" 0 done_old_app
    ExecWait '"$LOCALAPPDATA\DotsCS2Inventory\uninstall.exe" /S _?=$LOCALAPPDATA\DotsCS2Inventory'
    Delete "$LOCALAPPDATA\DotsCS2Inventory\uninstall.exe"
    RMDir "$LOCALAPPDATA\DotsCS2Inventory"
  done_old_app:
!macroend
