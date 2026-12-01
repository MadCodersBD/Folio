; NSIS Installer Hooks for Folio
; Ensures "Open With" and "Settings -> Default Apps" visibility under HKCU without requiring admin privileges.

!macro NSIS_HOOK_POSTINSTALL
  ; Friendly App Registration under Applications
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe" "FriendlyAppName" "Folio"
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'

  ; Supported Types
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe\SupportedTypes" ".md" ""
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe\SupportedTypes" ".markdown" ""
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe\SupportedTypes" ".mdown" ""
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe\SupportedTypes" ".mkd" ""
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe\SupportedTypes" ".eml" ""
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe\SupportedTypes" ".msg" ""

  ; ProgIDs
  WriteRegStr HKCU "Software\Classes\Folio.md" "" "Markdown Document"
  WriteRegStr HKCU "Software\Classes\Folio.md\DefaultIcon" "" '"$INSTDIR\${MAINBINARYNAME}.exe",0'
  WriteRegStr HKCU "Software\Classes\Folio.md\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'

  WriteRegStr HKCU "Software\Classes\Folio.eml" "" "Email Message"
  WriteRegStr HKCU "Software\Classes\Folio.eml\DefaultIcon" "" '"$INSTDIR\${MAINBINARYNAME}.exe",0'
  WriteRegStr HKCU "Software\Classes\Folio.eml\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'

  WriteRegStr HKCU "Software\Classes\Folio.msg" "" "Outlook Message"
  WriteRegStr HKCU "Software\Classes\Folio.msg\DefaultIcon" "" '"$INSTDIR\${MAINBINARYNAME}.exe",0'
  WriteRegStr HKCU "Software\Classes\Folio.msg\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'

  ; OpenWithProgids
  WriteRegStr HKCU "Software\Classes\.md\OpenWithProgids" "Folio.md" ""
  WriteRegStr HKCU "Software\Classes\.markdown\OpenWithProgids" "Folio.md" ""
  WriteRegStr HKCU "Software\Classes\.mdown\OpenWithProgids" "Folio.md" ""
  WriteRegStr HKCU "Software\Classes\.mkd\OpenWithProgids" "Folio.md" ""
  WriteRegStr HKCU "Software\Classes\.eml\OpenWithProgids" "Folio.eml" ""
  WriteRegStr HKCU "Software\Classes\.msg\OpenWithProgids" "Folio.msg" ""

  ; Capabilities & RegisteredApplications (Windows Default Apps)
  WriteRegStr HKCU "Software\Folio\Capabilities" "ApplicationName" "Folio"
  WriteRegStr HKCU "Software\Folio\Capabilities" "ApplicationDescription" "Fast native viewer for Markdown, EML, and Outlook MSG files"
  WriteRegStr HKCU "Software\Folio\Capabilities\FileAssociations" ".md" "Folio.md"
  WriteRegStr HKCU "Software\Folio\Capabilities\FileAssociations" ".markdown" "Folio.md"
  WriteRegStr HKCU "Software\Folio\Capabilities\FileAssociations" ".mdown" "Folio.md"
  WriteRegStr HKCU "Software\Folio\Capabilities\FileAssociations" ".mkd" "Folio.md"
  WriteRegStr HKCU "Software\Folio\Capabilities\FileAssociations" ".eml" "Folio.eml"
  WriteRegStr HKCU "Software\Folio\Capabilities\FileAssociations" ".msg" "Folio.msg"
  WriteRegStr HKCU "Software\RegisteredApplications" "Folio" "Software\Folio\Capabilities"

  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  DeleteRegValue HKCU "Software\RegisteredApplications" "Folio"
  DeleteRegKey HKCU "Software\Folio"
  DeleteRegKey HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe"
  DeleteRegKey HKCU "Software\Classes\Folio.md"
  DeleteRegKey HKCU "Software\Classes\Folio.eml"
  DeleteRegKey HKCU "Software\Classes\Folio.msg"
  DeleteRegValue HKCU "Software\Classes\.md\OpenWithProgids" "Folio.md"
  DeleteRegValue HKCU "Software\Classes\.markdown\OpenWithProgids" "Folio.md"
  DeleteRegValue HKCU "Software\Classes\.mdown\OpenWithProgids" "Folio.md"
  DeleteRegValue HKCU "Software\Classes\.mkd\OpenWithProgids" "Folio.md"
  DeleteRegValue HKCU "Software\Classes\.eml\OpenWithProgids" "Folio.eml"
  DeleteRegValue HKCU "Software\Classes\.msg\OpenWithProgids" "Folio.msg"

  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend
