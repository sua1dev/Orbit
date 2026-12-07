#ifndef OrbitVersion
  #error "Run npm run dist to supply the Orbit version and staged application."
#endif

#define OrbitExe "Yuwol.exe"
#define Capabilities "Software\Clients\StartMenuInternet\Orbit\Capabilities"
#define LegacyId "0d2ecc69-c300-5f71-b2dc-81426526d0db"
#define LegacyInstallKey "Software\" + LegacyId
#define LegacyUninstallKey "Software\Microsoft\Windows\CurrentVersion\Uninstall\" + LegacyId

[Setup]
AppId=com.orbitbrowser.desktop
AppName=Yuwol
AppVersion={#OrbitVersion}
AppPublisher=Yuwol
DefaultDirName={code:DefaultOrbitDir}
DefaultGroupName=Yuwol
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
OutputBaseFilename=Yuwol-Setup-{#OrbitVersion}-x64
SetupIconFile=..\renderer\orbit.ico
UninstallDisplayIcon={app}\{#OrbitExe}
Compression=lzma2/fast
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
RestartApplications=no
ChangesAssociations=yes
SetupMutex=OrbitSetupMutex

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"
Name: "korean"; MessagesFile: "compiler:Languages\Korean.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "{#OrbitPayload}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{userprograms}\Yuwol"; Filename: "{app}\{#OrbitExe}"; WorkingDir: "{app}"; AppUserModelID: "com.orbitbrowser.desktop"
Name: "{userdesktop}\Yuwol"; Filename: "{app}\{#OrbitExe}"; WorkingDir: "{app}"; AppUserModelID: "com.orbitbrowser.desktop"; Tasks: desktopicon

[Registry]
Root: HKCU; Subkey: "Software\Classes\OrbitBrowserURL"; ValueType: string; ValueData: "Yuwol URL"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\OrbitBrowserURL"; ValueType: string; ValueName: "URL Protocol"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\OrbitBrowserURL\DefaultIcon"; ValueType: string; ValueData: """{app}\{#OrbitExe}"",0"
Root: HKCU; Subkey: "Software\Classes\OrbitBrowserURL\shell\open\command"; ValueType: string; ValueData: """{app}\{#OrbitExe}"" ""%1"""
Root: HKCU; Subkey: "Software\Clients\StartMenuInternet\Orbit"; ValueType: string; ValueData: "Yuwol"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Clients\StartMenuInternet\Orbit\DefaultIcon"; ValueType: string; ValueData: """{app}\{#OrbitExe}"",0"
Root: HKCU; Subkey: "Software\Clients\StartMenuInternet\Orbit\shell\open\command"; ValueType: string; ValueData: """{app}\{#OrbitExe}"""
Root: HKCU; Subkey: "{#Capabilities}"; ValueType: string; ValueName: "ApplicationName"; ValueData: "Yuwol"
Root: HKCU; Subkey: "{#Capabilities}"; ValueType: string; ValueName: "ApplicationDescription"; ValueData: "Yuwol browser for web links and local documents."
Root: HKCU; Subkey: "{#Capabilities}"; ValueType: string; ValueName: "ApplicationIcon"; ValueData: """{app}\{#OrbitExe}"",0"
Root: HKCU; Subkey: "{#Capabilities}\Startmenu"; ValueType: string; ValueName: "StartMenuInternet"; ValueData: "Orbit"
Root: HKCU; Subkey: "{#Capabilities}\URLAssociations"; ValueType: string; ValueName: "http"; ValueData: "OrbitBrowserURL"
Root: HKCU; Subkey: "{#Capabilities}\URLAssociations"; ValueType: string; ValueName: "https"; ValueData: "OrbitBrowserURL"
Root: HKCU; Subkey: "Software\RegisteredApplications"; ValueType: string; ValueName: "Orbit"; ValueData: "{#Capabilities}"; Flags: uninsdeletevalue
#include OrbitAssociations

[Run]
Filename: "{app}\{#OrbitExe}"; Description: "{cm:LaunchProgram,Yuwol}"; Flags: nowait postinstall skipifsilent

[Code]
var
  PreviousOrbitDir: String;

function LegacyOrbitDir: String;
var
  Directory, Command: String;
begin
  Result := '';
  if RegQueryStringValue(HKCU, '{#LegacyInstallKey}', 'InstallLocation', Directory) and
     RegQueryStringValue(HKCU, '{#LegacyUninstallKey}', 'UninstallString', Command) and
     (CompareText(Command, '"' + AddBackslash(Directory) + 'Uninstall Orbit.exe" /currentuser') = 0) and
     FileExists(AddBackslash(Directory) + 'Orbit.exe') then
    Result := RemoveBackslashUnlessRoot(Directory);
end;

function DefaultOrbitDir(Param: String): String;
begin
  Result := LegacyOrbitDir;
  if Result = '' then
    Result := ExpandConstant('{localappdata}\Programs\Yuwol');
end;

// Keep the established AppId and association keys. Only display names and the
// executable change, so an upgrade retains installation and profile identity.
function InitializeSetup: Boolean;
var
  Directory, DisplayName: String;
begin
  PreviousOrbitDir := LegacyOrbitDir;
  if RegQueryStringValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\com.orbitbrowser.desktop_is1', 'InstallLocation', Directory) and
     RegQueryStringValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\com.orbitbrowser.desktop_is1', 'DisplayName', DisplayName) and
     (Pos('Orbit', DisplayName) = 1) and
     FileExists(AddBackslash(Directory) + 'Orbit.exe') then
    PreviousOrbitDir := RemoveBackslashUnlessRoot(Directory);
  Result := True;
end;

procedure RetireOwnedShortcut(Path, OldTarget: String);
var
  Wsh, Shortcut: Variant;
begin
  if not FileExists(Path) then exit;
  try
    Wsh := CreateOleObject('WScript.Shell');
    Shortcut := Wsh.CreateShortcut(Path);
    if CompareText(Shortcut.TargetPath, OldTarget) = 0 then
      DeleteFile(Path);
  except
    // Leave a shortcut untouched if its ownership cannot be established.
    Log('Could not inspect previous Orbit shortcut: ' + Path);
  end;
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  LegacyDir, OldTarget: String;
begin
  if CurStep = ssPostInstall then
  begin
    // Capture legacy ownership before retiring its executable below.
    LegacyDir := LegacyOrbitDir;
    if (PreviousOrbitDir <> '') and
       (CompareText(PreviousOrbitDir, RemoveBackslashUnlessRoot(ExpandConstant('{app}'))) = 0) then
    begin
      OldTarget := AddBackslash(PreviousOrbitDir) + 'Orbit.exe';
      RetireOwnedShortcut(ExpandConstant('{userprograms}\Orbit.lnk'), OldTarget);
      RetireOwnedShortcut(ExpandConstant('{userdesktop}\Orbit.lnk'), OldTarget);
      DeleteFile(OldTarget);
    end;
    if (LegacyDir <> '') and
       (CompareText(LegacyDir, RemoveBackslashUnlessRoot(ExpandConstant('{app}'))) = 0) then
    begin
      // Retire only the verified NSIS registration for this same directory.
      // Running the old uninstaller here would remove the newly installed app.
      DeleteFile(AddBackslash(LegacyDir) + 'Uninstall Orbit.exe');
      DeleteFile(AddBackslash(LegacyDir) + 'uninstallerIcon.ico');
      RegDeleteKeyIncludingSubkeys(HKCU, '{#LegacyUninstallKey}');
      RegDeleteKeyIncludingSubkeys(HKCU, '{#LegacyInstallKey}');
    end;
  end;
end;
