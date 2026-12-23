; « Kinta Ecole.exe » : petit programme sans fenêtre qui lance lanceur.js.
Unicode true
Name "Kinta École"
OutFile "${SORTIE}"
Icon "${ICONE}"
RequestExecutionLevel user
SilentInstall silent
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Kinta École"
VIAddVersionKey "FileDescription" "Kinta École"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Kinta"
!include FileFunc.nsh
Section
  ${GetParameters} $0
  SetOutPath "$EXEDIR"
  ExecShell "open" "$EXEDIR\KintaEcole-serveur.exe" '"$EXEDIR\lanceur.js" $0' SW_HIDE
SectionEnd
