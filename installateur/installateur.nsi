; Installateur Windows de Kinta École. Fabriqué par construire.sh.
Unicode true
!include MUI2.nsh
!include x64.nsh
!include WinVer.nsh

!define NOM "Kinta École"
!define CLE "Software\Microsoft\Windows\CurrentVersion\Uninstall\KintaEcole"
!define SERVEUR "KintaEcole-serveur.exe"
!define DONNEES "$APPDATA\Kinta Ecole" ; C:\ProgramData avec « SetShellVarContext all »

Name "${NOM}"
OutFile "${SORTIE}"
InstallDir "$PROGRAMFILES64\Kinta Ecole"
RequestExecutionLevel admin
SetCompressor /SOLID lzma
SetCompressorDictSize 64
BrandingText "Kinta École ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=1036 "ProductName" "${NOM}"
VIAddVersionKey /LANG=1036 "FileDescription" "Installation de Kinta École"
VIAddVersionKey /LANG=1036 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1036 "LegalCopyright" "Kinta"

!define MUI_ICON "${ICONE}"
!define MUI_UNICON "${ICONE}"
!define MUI_WELCOMEFINISHPAGE_BITMAP "${IMAGE}"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "${IMAGE}"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Installer Kinta École"
!define MUI_WELCOMEPAGE_TEXT "Kinta École va être installé sur cet ordinateur. Internet n'est pas nécessaire.$\r$\n$\r$\nSi Kinta École est déjà installé, il sera mis à jour. Les données de l'école sont gardées.$\r$\n$\r$\nCliquez sur Installer pour commencer."
!define MUI_FINISHPAGE_TITLE "Kinta École est prêt"
!define MUI_FINISHPAGE_TEXT "Une icône Kinta École est sur le bureau.$\r$\n$\r$\nKinta démarre aussi tout seul avec Windows, pour que les professeurs puissent s'y connecter."
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_TEXT "Ouvrir Kinta École maintenant"
!define MUI_FINISHPAGE_RUN_FUNCTION ouvrirKinta

!define MUI_PAGE_CUSTOMFUNCTION_SHOW boutonInstaller
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "French"

Function boutonInstaller
  GetDlgItem $0 $HWNDPARENT 1
  SendMessage $0 ${WM_SETTEXT} 0 "STR:&Installer"
FunctionEnd

; Ouvre Kinta avec les droits normaux de l'utilisateur, pas ceux de l'installateur.
Function ouvrirKinta
  Exec '"$WINDIR\explorer.exe" "$INSTDIR\Kinta Ecole.exe"'
FunctionEnd

Function .onInit
  SetShellVarContext all
  SetRegView 64
  ${IfNot} ${RunningX64}
  ${OrIfNot} ${AtLeastWin10}
    MessageBox MB_ICONSTOP "Kinta École demande Windows 10 ou 11, en 64 bits. Cet ordinateur est trop ancien." /SD IDOK
    Abort
  ${EndIf}
FunctionEnd
Function un.onInit
  SetShellVarContext all
  SetRegView 64
FunctionEnd

!macro arreterServeur
  nsExec::Exec 'taskkill /F /IM ${SERVEUR}'
  Pop $0
  Sleep 1000
!macroend

Section "Kinta"
  !insertmacro arreterServeur
  ; Copie de la base avant une mise à jour.
  CreateDirectory "${DONNEES}\backups"
  ${If} ${FileExists} "${DONNEES}\kinta.db"
    ClearErrors
    CopyFiles /SILENT "${DONNEES}\kinta.db" "${DONNEES}\backups\kinta-avant-mise-a-jour.db"
    ${If} ${Errors}
      MessageBox MB_ICONSTOP "La copie de sécurité des données n'a pas pu être faite. Rien n'a été changé. Vérifiez qu'il reste de la place sur le disque." /SD IDOK
      Abort
    ${EndIf}
  ${EndIf}
  ; Tous les comptes Windows de cet ordinateur peuvent utiliser Kinta (S-1-5-32-545 : Utilisateurs).
  nsExec::Exec 'icacls "${DONNEES}" /grant *S-1-5-32-545:(OI)(CI)M'
  Pop $0

  RMDir /r "$INSTDIR\app"
  SetOutPath "$INSTDIR"
  File /r "${CONTENU}/*"
  WriteUninstaller "$INSTDIR\Desinstaller.exe"

  CreateShortcut "$DESKTOP\Kinta École.lnk" "$INSTDIR\Kinta Ecole.exe"
  CreateDirectory "$SMPROGRAMS\Kinta École"
  CreateShortcut "$SMPROGRAMS\Kinta École\Kinta École.lnk" "$INSTDIR\Kinta Ecole.exe"
  CreateShortcut "$SMPROGRAMS\Kinta École\Remettre une sauvegarde.lnk" "$INSTDIR\${SERVEUR}" '"$INSTDIR\lanceur.js" --restaurer' "$INSTDIR\Kinta Ecole.exe"
  CreateShortcut "$SMSTARTUP\Kinta École.lnk" "$INSTDIR\Kinta Ecole.exe" "--silencieux"

  ; Téléphones et ordinateurs du Wi-Fi de l'école seulement, jamais internet.
  nsExec::Exec 'netsh advfirewall firewall delete rule name="Kinta Ecole"'
  Pop $0
  nsExec::Exec 'netsh advfirewall firewall add rule name="Kinta Ecole" dir=in action=allow program="$INSTDIR\${SERVEUR}" protocol=TCP localport=3210,3211 remoteip=localsubnet profile=any'
  Pop $0

  WriteRegStr HKLM "${CLE}" "DisplayName" "${NOM}"
  WriteRegStr HKLM "${CLE}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKLM "${CLE}" "Publisher" "Kinta"
  WriteRegStr HKLM "${CLE}" "DisplayIcon" "$INSTDIR\Kinta Ecole.exe"
  WriteRegStr HKLM "${CLE}" "UninstallString" '"$INSTDIR\Desinstaller.exe"'
  WriteRegDWORD HKLM "${CLE}" "NoModify" 1
  WriteRegDWORD HKLM "${CLE}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  !insertmacro arreterServeur
  nsExec::Exec 'netsh advfirewall firewall delete rule name="Kinta Ecole"'
  Pop $0
  Delete "$DESKTOP\Kinta École.lnk"
  Delete "$SMSTARTUP\Kinta École.lnk"
  RMDir /r "$SMPROGRAMS\Kinta École"
  RMDir /r "$INSTDIR\app"
  Delete "$INSTDIR\Kinta Ecole.exe"
  Delete "$INSTDIR\${SERVEUR}"
  Delete "$INSTDIR\lanceur.js"
  Delete "$INSTDIR\LICENCE-Node.txt"
  Delete "$INSTDIR\Desinstaller.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKLM "${CLE}"
  MessageBox MB_ICONINFORMATION "Kinta École est désinstallé. Les données de l'école sont gardées dans ${DONNEES}." /SD IDOK
SectionEnd
