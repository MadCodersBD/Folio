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
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe\SupportedTypes" ".mbox" ""
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe\SupportedTypes" ".mbx" ""
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe\SupportedTypes" ".json" ""
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe\SupportedTypes" ".yaml" ""
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe\SupportedTypes" ".yml" ""
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe\SupportedTypes" ".xml" ""
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe\SupportedTypes" ".csv" ""
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe\SupportedTypes" ".tsv" ""
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe\SupportedTypes" ".txt" ""
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe\SupportedTypes" ".log" ""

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

  WriteRegStr HKCU "Software\Classes\Folio.mbox" "" "Mailbox Archive"
  WriteRegStr HKCU "Software\Classes\Folio.mbox\DefaultIcon" "" '"$INSTDIR\${MAINBINARYNAME}.exe",0'
  WriteRegStr HKCU "Software\Classes\Folio.mbox\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'

  WriteRegStr HKCU "Software\Classes\Folio.json" "" "JSON Document"
  WriteRegStr HKCU "Software\Classes\Folio.json\DefaultIcon" "" '"$INSTDIR\${MAINBINARYNAME}.exe",0'
  WriteRegStr HKCU "Software\Classes\Folio.json\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'

  WriteRegStr HKCU "Software\Classes\Folio.yaml" "" "YAML Document"
  WriteRegStr HKCU "Software\Classes\Folio.yaml\DefaultIcon" "" '"$INSTDIR\${MAINBINARYNAME}.exe",0'
  WriteRegStr HKCU "Software\Classes\Folio.yaml\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'

  WriteRegStr HKCU "Software\Classes\Folio.xml" "" "XML Document"
  WriteRegStr HKCU "Software\Classes\Folio.xml\DefaultIcon" "" '"$INSTDIR\${MAINBINARYNAME}.exe",0'
  WriteRegStr HKCU "Software\Classes\Folio.xml\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'

  WriteRegStr HKCU "Software\Classes\Folio.csv" "" "CSV Spreadsheet"
  WriteRegStr HKCU "Software\Classes\Folio.csv\DefaultIcon" "" '"$INSTDIR\${MAINBINARYNAME}.exe",0'
  WriteRegStr HKCU "Software\Classes\Folio.csv\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'

  WriteRegStr HKCU "Software\Classes\Folio.tsv" "" "TSV Spreadsheet"
  WriteRegStr HKCU "Software\Classes\Folio.tsv\DefaultIcon" "" '"$INSTDIR\${MAINBINARYNAME}.exe",0'
  WriteRegStr HKCU "Software\Classes\Folio.tsv\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'

  WriteRegStr HKCU "Software\Classes\Folio.txt" "" "Plain Text Document"
  WriteRegStr HKCU "Software\Classes\Folio.txt\DefaultIcon" "" '"$INSTDIR\${MAINBINARYNAME}.exe",0'
  WriteRegStr HKCU "Software\Classes\Folio.txt\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'

  WriteRegStr HKCU "Software\Classes\Folio.log" "" "Log File"
  WriteRegStr HKCU "Software\Classes\Folio.log\DefaultIcon" "" '"$INSTDIR\${MAINBINARYNAME}.exe",0'
  WriteRegStr HKCU "Software\Classes\Folio.log\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'

  ; OpenWithProgids
  WriteRegStr HKCU "Software\Classes\.md\OpenWithProgids" "Folio.md" ""
  WriteRegStr HKCU "Software\Classes\.markdown\OpenWithProgids" "Folio.md" ""
  WriteRegStr HKCU "Software\Classes\.mdown\OpenWithProgids" "Folio.md" ""
  WriteRegStr HKCU "Software\Classes\.mkd\OpenWithProgids" "Folio.md" ""
  WriteRegStr HKCU "Software\Classes\.eml\OpenWithProgids" "Folio.eml" ""
  WriteRegStr HKCU "Software\Classes\.msg\OpenWithProgids" "Folio.msg" ""
  WriteRegStr HKCU "Software\Classes\.mbox\OpenWithProgids" "Folio.mbox" ""
  WriteRegStr HKCU "Software\Classes\.mbx\OpenWithProgids" "Folio.mbox" ""
  WriteRegStr HKCU "Software\Classes\.json\OpenWithProgids" "Folio.json" ""
  WriteRegStr HKCU "Software\Classes\.yaml\OpenWithProgids" "Folio.yaml" ""
  WriteRegStr HKCU "Software\Classes\.yml\OpenWithProgids" "Folio.yaml" ""
  WriteRegStr HKCU "Software\Classes\.xml\OpenWithProgids" "Folio.xml" ""
  WriteRegStr HKCU "Software\Classes\.csv\OpenWithProgids" "Folio.csv" ""
  WriteRegStr HKCU "Software\Classes\.tsv\OpenWithProgids" "Folio.tsv" ""
  WriteRegStr HKCU "Software\Classes\.txt\OpenWithProgids" "Folio.txt" ""
  WriteRegStr HKCU "Software\Classes\.log\OpenWithProgids" "Folio.log" ""

  ; Capabilities & RegisteredApplications (Windows Default Apps)
  WriteRegStr HKCU "Software\Folio\Capabilities" "ApplicationName" "Folio"
  WriteRegStr HKCU "Software\Folio\Capabilities" "ApplicationDescription" "Fast native viewer for Markdown, Email/MBOX, Structured Data, and Plain Text/Logs"
  WriteRegStr HKCU "Software\Folio\Capabilities\FileAssociations" ".md" "Folio.md"
  WriteRegStr HKCU "Software\Folio\Capabilities\FileAssociations" ".markdown" "Folio.md"
  WriteRegStr HKCU "Software\Folio\Capabilities\FileAssociations" ".mdown" "Folio.md"
  WriteRegStr HKCU "Software\Folio\Capabilities\FileAssociations" ".mkd" "Folio.md"
  WriteRegStr HKCU "Software\Folio\Capabilities\FileAssociations" ".eml" "Folio.eml"
  WriteRegStr HKCU "Software\Folio\Capabilities\FileAssociations" ".msg" "Folio.msg"
  WriteRegStr HKCU "Software\Folio\Capabilities\FileAssociations" ".mbox" "Folio.mbox"
  WriteRegStr HKCU "Software\Folio\Capabilities\FileAssociations" ".mbx" "Folio.mbox"
  WriteRegStr HKCU "Software\Folio\Capabilities\FileAssociations" ".json" "Folio.json"
  WriteRegStr HKCU "Software\Folio\Capabilities\FileAssociations" ".yaml" "Folio.yaml"
  WriteRegStr HKCU "Software\Folio\Capabilities\FileAssociations" ".yml" "Folio.yaml"
  WriteRegStr HKCU "Software\Folio\Capabilities\FileAssociations" ".xml" "Folio.xml"
  WriteRegStr HKCU "Software\Folio\Capabilities\FileAssociations" ".csv" "Folio.csv"
  WriteRegStr HKCU "Software\Folio\Capabilities\FileAssociations" ".tsv" "Folio.tsv"
  WriteRegStr HKCU "Software\Folio\Capabilities\FileAssociations" ".txt" "Folio.txt"
  WriteRegStr HKCU "Software\Folio\Capabilities\FileAssociations" ".log" "Folio.log"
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
  DeleteRegKey HKCU "Software\Classes\Folio.mbox"
  DeleteRegKey HKCU "Software\Classes\Folio.json"
  DeleteRegKey HKCU "Software\Classes\Folio.yaml"
  DeleteRegKey HKCU "Software\Classes\Folio.xml"
  DeleteRegKey HKCU "Software\Classes\Folio.csv"
  DeleteRegKey HKCU "Software\Classes\Folio.tsv"
  DeleteRegKey HKCU "Software\Classes\Folio.txt"
  DeleteRegKey HKCU "Software\Classes\Folio.log"
  DeleteRegValue HKCU "Software\Classes\.md\OpenWithProgids" "Folio.md"
  DeleteRegValue HKCU "Software\Classes\.markdown\OpenWithProgids" "Folio.md"
  DeleteRegValue HKCU "Software\Classes\.mdown\OpenWithProgids" "Folio.md"
  DeleteRegValue HKCU "Software\Classes\.mkd\OpenWithProgids" "Folio.md"
  DeleteRegValue HKCU "Software\Classes\.eml\OpenWithProgids" "Folio.eml"
  DeleteRegValue HKCU "Software\Classes\.msg\OpenWithProgids" "Folio.msg"
  DeleteRegValue HKCU "Software\Classes\.mbox\OpenWithProgids" "Folio.mbox"
  DeleteRegValue HKCU "Software\Classes\.mbx\OpenWithProgids" "Folio.mbox"
  DeleteRegValue HKCU "Software\Classes\.json\OpenWithProgids" "Folio.json"
  DeleteRegValue HKCU "Software\Classes\.yaml\OpenWithProgids" "Folio.yaml"
  DeleteRegValue HKCU "Software\Classes\.yml\OpenWithProgids" "Folio.yaml"
  DeleteRegValue HKCU "Software\Classes\.xml\OpenWithProgids" "Folio.xml"
  DeleteRegValue HKCU "Software\Classes\.csv\OpenWithProgids" "Folio.csv"
  DeleteRegValue HKCU "Software\Classes\.tsv\OpenWithProgids" "Folio.tsv"
  DeleteRegValue HKCU "Software\Classes\.txt\OpenWithProgids" "Folio.txt"
  DeleteRegValue HKCU "Software\Classes\.log\OpenWithProgids" "Folio.log"

  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend
