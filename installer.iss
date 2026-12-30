[Setup]
AppId=io.github.shanggyx.Probe
AppName=Probe
AppVersion={#AppVersion}
AppPublisher=shanggyx
AppPublisherURL=https://github.com/shanggyx/Probe
AppSupportURL=https://github.com/shanggyx/Probe/issues
VersionInfoVersion={#AppVersion}.0
DefaultDirName={localappdata}\Programs\Probe
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
DisableProgramGroupPage=yes
DisableDirPage=no
WizardStyle=modern
CloseApplications=yes
RestartApplications=no
UninstallDisplayIcon={app}\Probe.exe
SetupIconFile={#Stage}\Probe.ico
OutputDir=dist
#ifdef Delta
OutputBaseFilename=Probe-Update-{#AppVersion}-x64
#else
OutputBaseFilename=Probe-Setup-{#AppVersion}-x64
#endif
Compression=lzma2/fast
SolidCompression=yes

[Languages]
Name: "zhcn"; MessagesFile: "compiler:Languages\ChineseSimplified.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
#ifdef Delta
Source: "{#Manifest}"; DestName: "runtime.sha256"; Flags: dontcopy
Source: "{#Stage}\resources\app\*"; DestDir: "{app}\resources\app"; Excludes: "\node_modules\*"; Flags: ignoreversion recursesubdirs
Source: "{#Stage}\Probe.ico"; DestDir: "{app}"; Flags: ignoreversion
#else
Source: "{#Stage}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
#endif

[INI]
Filename: "{app}\Probe.install.ini"; Section: "Setup"; Key: "Installed"; String: "1"; Flags: uninsdeleteentry uninsdeletesectionifempty

[Icons]
Name: "{autoprograms}\Probe"; Filename: "{app}\Probe.exe"; WorkingDir: "{app}"; IconFilename: "{app}\Probe.ico"; AppUserModelID: "io.github.shanggyx.Probe"
Name: "{autodesktop}\Probe"; Filename: "{app}\Probe.exe"; WorkingDir: "{app}"; IconFilename: "{app}\Probe.ico"; AppUserModelID: "io.github.shanggyx.Probe"; Tasks: desktopicon

[Run]
Filename: "{app}\Probe.exe"; WorkingDir: "{app}"; Flags: nowait skipifnotsilent; Check: ReopenRequested
Filename: "{app}\Probe.exe"; Description: "{cm:LaunchProgram,Probe}"; Flags: nowait postinstall skipifsilent

[Code]
function ReopenRequested: Boolean;
begin
  Result := ExpandConstant('{param:PROBERESTART|0}') = '1';
end;

#ifdef Delta
function Compatible(const Folder: String): Boolean;
var
  Lines: TArrayOfString;
  I: Integer;
  Item, Launcher, Version, Registered: String;
begin
  Result := False;
  if not RegQueryStringValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\io.github.shanggyx.Probe_is1', 'InstallLocation', Registered) then exit;
  if CompareText(AddBackslash(Registered), Folder) <> 0 then exit;
  if not RegQueryStringValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\io.github.shanggyx.Probe_is1', 'DisplayVersion', Version) then exit;
  if not ((Version = '0.6.3') or (Version = '0.6.4') or (Version = '0.6.5') or (Version = '0.6.6') or (Version = '0.6.7') or (Version = '0.6.8') or (Version = '0.6.9') or (Version = '0.6.10') or (Version = '{#AppVersion}')) then exit;
  if GetIniString('Setup', 'Installed', '', Folder+'Probe.install.ini') <> '1' then exit;
  if not FileExists(Folder+'Probe.exe') then exit;
  Launcher := GetSHA256OfFile(Folder+'Probe.exe');
  if (CompareText(Launcher, '2203B7711AD81528821E87AAC3A9783473B225E537F5E150B33D6F289C4314CE') <> 0) and
     (CompareText(Launcher, '548372765C6A62A16E38E14C927CE0FED2B1EB35999901297599923843016D0A') <> 0) and
     (CompareText(Launcher, 'C0097BB7F869053EE3B05ADDE6522743C697FC16B48C2F5A1804A51E0B25B9E5') <> 0) and
     (CompareText(Launcher, 'DFFBED7685BD928FFCDA045C8A36D5D438A26FA483A5E146C7FA9F476801A7F1') <> 0) and
     (CompareText(Launcher, 'A99F3D022D2E771FF9453F940C3EA808068A98F7CE28F513B34289F649AA2114') <> 0) and
     (CompareText(Launcher, '592AB1CC32D2FAE208C7FEB2633F48033479A484DAA21B4CF5B038FE76223277') <> 0) and
     (CompareText(Launcher, '5238DA37B7E3911C7C4B8058B46E082F760D39EF5ACA28B16F561EEA606C25F1') <> 0) and
     (CompareText(Launcher, '{#LauncherHash}') <> 0) then exit;
  if not FileExists(ExpandConstant('{tmp}\runtime.sha256')) then ExtractTemporaryFile('runtime.sha256');
  if not LoadStringsFromFile(ExpandConstant('{tmp}\runtime.sha256'), Lines) or (GetArrayLength(Lines)<10) then exit;
  for I := 0 to GetArrayLength(Lines)-1 do begin
    if Lines[I] = '' then continue;
    Item := Folder + Copy(Lines[I], 67, Length(Lines[I]));
    if not FileExists(Item) then exit;
    if CompareText(GetSHA256OfFile(Item),Copy(Lines[I],1,64)) <> 0 then begin
      Log('Runtime differs: '+Item);
      exit;
    end;
  end;
  Result := True;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  Result := '';
  if not Compatible(AddBackslash(ExpandConstant('{app}'))) then
    Result := '未找到兼容的 Probe 安装版或运行时文件已变更。请使用完整安装包 Probe-Setup-{#AppVersion}-x64.exe。';
end;
#endif
