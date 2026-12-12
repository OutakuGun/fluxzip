; FluxZip: Explorer context menu (per-user, HKCU). Included by electron-builder.
!define FZ_EXE "$INSTDIR\${APP_EXECUTABLE_FILENAME}"

!macro FzVerb ROOT KEY LABEL ARGS
  WriteRegStr HKCU "${ROOT}\shell\${KEY}" "MUIVerb" "${LABEL}"
  WriteRegStr HKCU "${ROOT}\shell\${KEY}" "MultiSelectModel" "Player"
  WriteRegStr HKCU "${ROOT}\shell\${KEY}\command" "" '"${FZ_EXE}" ${ARGS} "%1"'
!macroend

!macro FzMenu ROOT TITLE
  WriteRegStr HKCU "${ROOT}" "MUIVerb" "${TITLE}"
  WriteRegStr HKCU "${ROOT}" "Icon" "${FZ_EXE},0"
  WriteRegStr HKCU "${ROOT}" "SubCommands" ""
!macroend

!macro FzArchiveMenu EXT
  !insertmacro FzMenu "Software\Classes\SystemFileAssociations\.${EXT}\shell\FluxZip.x" "FluxZip 解压"
  !insertmacro FzVerb "Software\Classes\SystemFileAssociations\.${EXT}\shell\FluxZip.x" "1smart" "智能解压到此处" "--x-smart"
  !insertmacro FzVerb "Software\Classes\SystemFileAssociations\.${EXT}\shell\FluxZip.x" "2folder" "解压到同名文件夹" "--x-folder"
  !insertmacro FzVerb "Software\Classes\SystemFileAssociations\.${EXT}\shell\FluxZip.x" "3here" "解压到当前位置" "--x-here"
  !insertmacro FzVerb "Software\Classes\SystemFileAssociations\.${EXT}\shell\FluxZip.x" "4open" "用 FluxZip 打开…" "--open"
!macroend

!macro FzAddMenu ROOT
  !insertmacro FzMenu "${ROOT}\shell\FluxZip.add" "FluxZip 压缩"
  !insertmacro FzVerb "${ROOT}\shell\FluxZip.add" "1zip" "压缩成 ZIP" "--add-zip"
  !insertmacro FzVerb "${ROOT}\shell\FluxZip.add" "27z" "压缩成 7Z" "--add-7z"
  !insertmacro FzVerb "${ROOT}\shell\FluxZip.add" "3opts" "压缩选项…" "--add"
!macroend

!macro customInstall
  !insertmacro FzArchiveMenu "zip"
  !insertmacro FzArchiveMenu "7z"
  !insertmacro FzArchiveMenu "rar"
  !insertmacro FzArchiveMenu "tar"
  !insertmacro FzArchiveMenu "gz"
  !insertmacro FzArchiveMenu "tgz"
  !insertmacro FzArchiveMenu "bz2"
  !insertmacro FzArchiveMenu "tbz2"
  !insertmacro FzArchiveMenu "tbz"
  !insertmacro FzArchiveMenu "xz"
  !insertmacro FzArchiveMenu "txz"
  !insertmacro FzArchiveMenu "zst"
  !insertmacro FzArchiveMenu "tzst"
  !insertmacro FzArchiveMenu "lzma"
  !insertmacro FzArchiveMenu "br"
  !insertmacro FzArchiveMenu "cab"
  !insertmacro FzArchiveMenu "iso"
  !insertmacro FzArchiveMenu "wim"
  !insertmacro FzArchiveMenu "cpio"
  !insertmacro FzArchiveMenu "xar"
  !insertmacro FzArchiveMenu "deb"
  !insertmacro FzArchiveMenu "rpm"
  !insertmacro FzArchiveMenu "lzh"
  !insertmacro FzArchiveMenu "lha"
  !insertmacro FzArchiveMenu "arj"
  !insertmacro FzArchiveMenu "z"
  !insertmacro FzArchiveMenu "lz"
  !insertmacro FzArchiveMenu "001"
  !insertmacro FzAddMenu "Software\Classes\*"
  !insertmacro FzAddMenu "Software\Classes\Directory"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro customUnInstall
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.zip\shell\FluxZip.x"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.7z\shell\FluxZip.x"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.rar\shell\FluxZip.x"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.tar\shell\FluxZip.x"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.gz\shell\FluxZip.x"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.tgz\shell\FluxZip.x"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.bz2\shell\FluxZip.x"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.tbz2\shell\FluxZip.x"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.tbz\shell\FluxZip.x"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.xz\shell\FluxZip.x"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.txz\shell\FluxZip.x"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.zst\shell\FluxZip.x"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.tzst\shell\FluxZip.x"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.lzma\shell\FluxZip.x"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.br\shell\FluxZip.x"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.cab\shell\FluxZip.x"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.iso\shell\FluxZip.x"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.wim\shell\FluxZip.x"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.cpio\shell\FluxZip.x"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.xar\shell\FluxZip.x"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.deb\shell\FluxZip.x"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.rpm\shell\FluxZip.x"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.lzh\shell\FluxZip.x"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.lha\shell\FluxZip.x"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.arj\shell\FluxZip.x"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.z\shell\FluxZip.x"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.lz\shell\FluxZip.x"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.001\shell\FluxZip.x"
  DeleteRegKey HKCU "Software\Classes\*\shell\FluxZip.add"
  DeleteRegKey HKCU "Software\Classes\Directory\shell\FluxZip.add"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
