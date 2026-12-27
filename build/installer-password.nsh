!include "nsDialogs.nsh"
!include "LogicLib.nsh"

!ifndef GATE_SALT
  !error "The protected installer must be built with a password verifier"
!endif
!ifndef GATE_VERIFIER
  !error "The protected installer must be built with a password verifier"
!endif

!ifndef BUILD_UNINSTALLER
Var GatePasswordField

!macro GatePage
  Page custom GateShow GateLeave
!macroend

!macro GateSilentCheck
  IfSilent 0 +3
    SetErrorLevel 1
    Quit
!macroend

Function GateShow
  nsDialogs::Create 1018
  Pop $0
  ${If} $0 == error
    SetErrorLevel 1
    Quit
  ${EndIf}
  ${NSD_CreateLabel} 0 0 100% 24u "Enter the installer password to continue."
  Pop $0
  ${NSD_CreatePassword} 0 28u 100% 14u ""
  Pop $GatePasswordField
  ${NSD_SetTextLimit} $GatePasswordField 1023
  ${NSD_SetFocus} $GatePasswordField
  nsDialogs::Show
FunctionEnd

Function GateLeave
  System::Call 'user32::GetWindowTextLengthW(p $GatePasswordField)i.r5'
  ${If} $5 == 0
    MessageBox MB_ICONSTOP "Incorrect password."
    Abort
  ${EndIf}

  ; GetWindowTextW and the build script both use UTF-16LE code units.
  IntOp $0 $5 + 1
  IntOp $5 $5 * 2
  IntOp $8 $5 + 2
  System::Alloc $8
  Pop $1
  StrCpy $2 0
  StrCpy $3 0
  StrCpy $6 0
  ${If} $1 == 0
    ${NSD_SetText} $GatePasswordField ""
    ${NSD_Edit_EmptyUndoBuffer} $GatePasswordField
    Goto gate_error
  ${EndIf}
  System::Call 'user32::GetWindowTextW(p $GatePasswordField, p r1, i r0)i.r4'
  ${NSD_SetText} $GatePasswordField ""
  ${NSD_Edit_EmptyUndoBuffer} $GatePasswordField
  IntOp $8 $0 - 1
  ${If} $4 != $8
    Goto gate_error
  ${EndIf}
  System::Alloc 16
  Pop $2
  System::Alloc 32
  Pop $6
  ${If} $2 == 0
  ${OrIf} $6 == 0
    Goto gate_error
  ${EndIf}
  StrCpy $7 0
gate_salt_loop:
  IntOp $8 $7 * 2
  StrCpy $9 "${GATE_SALT}" 2 $8
  IntOp $9 "0x$9" + 0
  IntOp $8 $2 + $7
  System::Call '*$8(&i1 r9)'
  IntOp $7 $7 + 1
  IntCmp $7 16 0 gate_salt_loop gate_error

  StrCpy $4 -1
  ClearErrors
  System::Call 'bcrypt::BCryptOpenAlgorithmProvider(*p .r3, w "SHA256", p 0, i 8)i.r4'
  IfErrors gate_error
  ${If} $4 != 0
    Goto gate_error
  ${EndIf}
  StrCpy $4 -1
  ClearErrors
  System::Call 'bcrypt::BCryptDeriveKeyPBKDF2(p r3, p r1, i r5, p r2, i 16, l 600000, p r6, i 32, i 0)i.r4'
  IfErrors gate_error
  ${If} $4 != 0
    Goto gate_error
  ${EndIf}
  StrCpy $7 0
  StrCpy $4 0
gate_compare_loop:
  IntOp $8 $6 + $7
  System::Call '*$8(&i1 .r9)'
  IntOp $9 $9 & 255
  IntOp $8 $7 * 2
  StrCpy $0 "${GATE_VERIFIER}" 2 $8
  IntOp $0 "0x$0" + 0
  IntOp $9 $9 ^ $0
  IntOp $4 $4 | $9
  IntOp $7 $7 + 1
  IntCmp $7 32 gate_cleanup gate_compare_loop gate_error

gate_error:
  StrCpy $4 -1
gate_cleanup:
  ${If} $3 != 0
    System::Call 'bcrypt::BCryptCloseAlgorithmProvider(p r3, i 0)'
  ${EndIf}
  ${If} $1 != 0
    IntOp $5 $5 + 2
    System::Call 'msvcrt::memset(p r1, i 0, p r5)p'
    System::Free $1
  ${EndIf}
  ${If} $2 != 0
    System::Free $2
  ${EndIf}
  ${If} $6 != 0
    System::Call 'msvcrt::memset(p r6, i 0, p 32)p'
    System::Free $6
  ${EndIf}
  StrCpy $0 ""
  ${If} $4 != 0
    MessageBox MB_ICONSTOP "Incorrect password or password verification unavailable."
    Abort
  ${EndIf}
  Call PasswordPostInit
FunctionEnd

!macro customInstall
  ClearErrors
  System::Call 'kernel32::GetSystemTimeAsFileTime(*l .r0)'
  IfErrors install_stamp_error
  System::Int64Op $0 >> 32
  Pop $1
  IntFmt $1 "%08X" $1
  System::Int64Op $0 & 0xFFFFFFFF
  Pop $2
  IntFmt $2 "%08X" $2
  ClearErrors
  FileOpen $3 "$INSTDIR\resources\installation.dat.tmp" w
  IfErrors install_stamp_error
  FileWrite $3 "$1$2"
  IfErrors 0 +3
    FileClose $3
    Goto install_stamp_error
  FileClose $3
  IfErrors install_stamp_error
  System::Call 'kernel32::MoveFileExW(w "$INSTDIR\resources\installation.dat.tmp", w "$INSTDIR\resources\installation.dat", i 9)i.r0'
  ${If} $0 == 0
    Goto install_stamp_error
  ${EndIf}
  Goto install_stamp_done
install_stamp_error:
  Delete "$INSTDIR\resources\installation.dat.tmp"
  MessageBox MB_ICONSTOP "Could not save the installation date. Close the app and run this installer again."
  SetErrorLevel 1
  Abort
install_stamp_done:
!macroend
!endif
