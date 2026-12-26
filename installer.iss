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
OutputBaseFilename=Probe-Setup-{#AppVersion}-x64
Compression=lzma2/fast
SolidCompression=yes

[Languages]
Name: "zhcn"; MessagesFile: "compiler:Languages\ChineseSimplified.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "{#Stage}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[INI]
Filename: "{app}\Probe.install.ini"; Section: "Setup"; Key: "Installed"; String: "1"; Flags: uninsdeleteentry uninsdeletesectionifempty

[Icons]
Name: "{autoprograms}\Probe"; Filename: "{app}\Probe.exe"; IconFilename: "{app}\Probe.ico"; AppUserModelID: "io.github.shanggyx.Probe"
Name: "{autodesktop}\Probe"; Filename: "{app}\Probe.exe"; IconFilename: "{app}\Probe.ico"; AppUserModelID: "io.github.shanggyx.Probe"; Tasks: desktopicon

[Run]
Filename: "{app}\Probe.exe"; Description: "{cm:LaunchProgram,Probe}"; Flags: nowait postinstall skipifsilent
