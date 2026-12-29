; =====================================================================
; Ladescan voor pc: een venster (WebView2) om het meegeleverde scherm.
;
; Het scherm zit in de .exe en wordt uitgepakt in %LOCALAPPDATA%\Ladescan.
; Er wordt geen website geladen: pc.ladescan.example is geen bestaand adres,
; maar een naam die WebView2 naar die map laat wijzen. Een https-naam is
; nodig, omdat versleutelen en bewaren in de browser anders niet mag.
;
; /rooktest <bestand>: start, controleert of het scherm, bewaren en
; versleutelen werken, schrijft de uitslag weg en sluit (voor de bouw op GitHub).
; Met /wissen erachter gooit hij daarna alle gegevens weg, net als de knop Alles wissen.
; Met /runner erachter doet de autorunner een ronde op het nagemaakte Pharmacom (pc/proef), nooit op het echte.
; Met /overzicht haalt hij het overzicht op uit het nagemaakte Pharmacom Classic en Nieuw.
; Met /parameters stelt hij de gewenste voorraad in op het nagemaakte Pharmacom.
; Met achter /runner een snelkoppeling start hij dat eerst zelf, en logt in met een verzonnen code.
; Met /update <adres> haalt hij een nieuwe versie van dat adres en zet hem op de vaste plek.
; =====================================================================
#Requires AutoHotkey v2.0 64-bit
#SingleInstance Ignore
#NoTrayIcon
#Include bouw\scherm.ahk
#Include lib\WebView2\WebView2.ahk
#Include Runner.ahk
#Include Nieuw.ahk
#Include Update.ahk
;@Ahk2Exe-SetName Ladescan voor pc
;@Ahk2Exe-SetDescription Ladescan voor pc
;@Ahk2Exe-SetMainIcon ..\public\favicon.ico

global Herkomst := "pc.ladescan.example"
global AppMap := EnvGet("LOCALAPPDATA") "\Ladescan"

; Zo min mogelijk eigen verkeer van de browser
global BrowserOpties := "--disable-features=msSmartScreenProtection"
    . " --disable-background-networking --disable-component-update --disable-domain-reliability --disable-sync --no-pings"

; De stand Geen internet: dit bestand bestaat, en de browser krijgt geen naamserver en een proxy die er niet is.
; Het eigen scherm komt uit de map en heeft geen netwerk nodig.
global GeenInternetBestand := AppMap "\geen-internet.txt"
GeenInternet() => FileExist(GeenInternetBestand) != ""

class Venster {
    static Gui := "", Wvc := "", Wv := "", Registraties := []

    static Open() {
        DirCreate AppMap "\scherm"
        PlaatsScherm(AppMap "\scherm")
        FileInstall "lib\WebView2\64bit\WebView2Loader.dll", AppMap "\WebView2Loader.dll", 1

        g := Gui("+Resize +MinSize800x600", "Ladescan voor pc")
        g.BackColor := "EEF2F7"
        g.MarginX := g.MarginY := 0
        g.OnEvent("Close", (*) => Venster.Sluit(0))
        g.OnEvent("Size", (gui, stand, *) => stand != -1 && Venster.Wvc ? Venster.Wvc.Fill() : 0)
        this.Gui := g
        ; meteen schermvullend; de maat geldt als je het venster zelf kleiner maakt
        g.Show("w1160 h800 Maximize")

        this.Wvc := WebView2.CreateControllerAsync(g.Hwnd, { AdditionalBrowserArguments: BrowserOpties (GeenInternet()
                ? ' --proxy-server="127.0.0.1:9" --proxy-bypass-list="<-loopback>" --host-resolver-rules="MAP * ~NOTFOUND"' : "") },
            AppMap "\WebView2", "", AppMap "\WebView2Loader.dll").await2()
        this.Wv := this.Wvc.CoreWebView2
        s := this.Wv.Settings
        s.AreDefaultContextMenusEnabled := false
        s.AreDevToolsEnabled := false
        s.IsStatusBarEnabled := false

        this.Registraties.Push(this.Wv.WebMessageReceived(Bericht))
        this.Registraties.Push(this.Wv.NavigationStarting(AlleenEigenScherm))
        this.Registraties.Push(this.Wv.NewWindowRequested((wv, a) => a.Handled := true))
        ; 0 = andere pagina's krijgen geen toegang tot deze map
        this.Wv.SetVirtualHostNameToFolderMapping(Herkomst, AppMap "\scherm", 0)
        this.Wv.Navigate("https://" Herkomst "/index.html" (Rooktest.Runner ? "?runnerproef=" Rooktest.Proef : GeenInternet() ? "?geeninternet=1" : ""))
    }

    ; Eerst de browser sluiten, en pas via een timer stoppen: afsluiten midden in een bericht van WebView2
    ; laat het programma vastlopen
    static Sluit(code, daarna := "") => SetTimer(() => Venster.Stop(code, daarna), -50)
    static Stop(code, daarna) {
        this.Registraties := []
        pid := 0
        if this.Wv
            try pid := this.Wv.BrowserProcessId
        if this.Wvc
            try this.Wvc.Close()
        this.Wv := "", this.Wvc := ""
        if daarna = ""
            ExitApp code
        ; de browser houdt de map vast tot hij helemaal weg is
        if pid
            ProcessWaitClose pid, 15
        if InStr(daarna, "wissen") {
            gelukt := WisGegevens()
            if daarna = "wissen en stoppen" {
                FileOpen(Rooktest.Bestand ".gewist", "w", "UTF-8-RAW").Write(gelukt ? "ja" : "nee")
                ExitApp code
            }
            if !gelukt
                MsgBox "Niet alle gegevens konden worden gewist. Sluit Ladescan en verwijder deze map zelf:`n`n" AppMap "\WebView2",
                    "Ladescan voor pc", "Icon!"
        }
        if daarna = "programma" {
            ; het venster eerst weg: het nieuwe exemplaar ziet dit anders als een Ladescan die nog open is
            this.Gui.Destroy()
            Run '"' Update.Exe '" /restart', Update.Map
            ExitApp code
        }
        Reload
    }
}

; Alles wat Ladescan heeft bewaard, staat in de map van de browser; alleen de code voor Pharmacom staat apart
WisGegevens() {
    try Runner.WisCode()
    loop 20 {
        if !DirExist(AppMap "\WebView2")
            break
        try DirDelete AppMap "\WebView2", true
        Sleep 250
    }
    return !DirExist(AppMap "\WebView2") && !FileExist(Runner.CodeBestand)
}

; Het venster toont alleen het eigen scherm, nooit een website
AlleenEigenScherm(wv, args) {
    if InStr(args.Uri, "https://" Herkomst "/") != 1
        args.Cancel := true
}

; Een eigen bericht komt meteen aan; een timer pas na 10 tot 16 ms, en dat telt op bij elke toets en elk scherm
OnMessage(0x8001, (*) => (Runner.Doe(Runner.Rij.RemoveAt(1)), 0), 5)

Bericht(wv, args) {
    ; niets er tussendoor: ook een eigen bericht moet wachten tot dit bericht van WebView2 klaar is
    Critical
    try tekst := args.TryGetWebMessageAsString()
    catch
        return
    ; buiten dit bericht om: wachten binnen een bericht van WebView2 laat het programma vastlopen
    if InStr(tekst, "runner ") = 1
        Runner.Rij.Push(tekst), PostMessage(0x8001, 0, 0, , A_ScriptHwnd)
    else if Rooktest.Bestand != ""
        Rooktest.Bericht(tekst)
    else if tekst = "wissen"
        Venster.Sluit(0, "wissen")
    else if InStr(tekst, "programma ") = 1
        SetTimer(() => Update.Doe(SubStr(tekst, 11)), -1)
    else if tekst = "overzicht kiezen"
        SetTimer(KiesOverzicht, -1)
    else if tekst = "internet uit" || tekst = "internet aan" {
        if tekst = "internet uit"
            FileOpen(GeenInternetBestand, "w", "UTF-8-RAW").Write("Ladescan voor pc gebruikt geen internet.")
        else if GeenInternet()
            FileDelete GeenInternetBestand
        Venster.Sluit(0, "opnieuw")
    }
}

; Laat het overzicht kiezen, te beginnen in de map waar Pharmacom zijn rapporten neerzet, en geeft de inhoud aan het scherm.
; Een webpagina mag zelf geen map voorstellen.
global RapportMap := "C:\PPCOMM"
KiesOverzicht() {
    static open := false
    if open
        return
    open := true
    try {
        Venster.Gui.Opt("+OwnDialogs")
        pad := FileSelect(3, DirExist(RapportMap) ? RapportMap : "", "Inventarisatie-overzicht kiezen", "Inventarisatie-overzicht (LOG*)")
        if pad != "" && Venster.Wv
            Venster.Wv.PostWebMessageAsString(LeesOverzicht(pad))
    } finally
        open := false
}
LeesOverzicht(pad) {
    try {
        if FileGetSize(pad) > 50 * 1024 * 1024
            throw Error("te groot")
        b := FileRead(pad, "RAW")
        SplitPath pad, &naam
        return '{"overzicht":"' (b.Size ? Beeld.Base64(b.Ptr, b.Size) : "") '","naam":"' RegExReplace(naam, '[^\w. -]', "_") '"}'
    } catch
        return '{"overzicht":null}'
}

; ---------------------------------------------------------------------
class Rooktest {
    static Bestand := "", Wissen := false, Runner := false, Proef := "1", Bijwerken := false
    static Js := "
    (
    (async () => {
      const uit = { veilig: isSecureContext, scherm: document.querySelector('h1')?.textContent ?? '' };
      try {
        const db = await new Promise((ok, fout) => {
          const v = indexedDB.open('rooktest');
          v.onsuccess = () => ok(v.result);
          v.onerror = () => fout(v.error);
        });
        db.close();
        indexedDB.deleteDatabase('rooktest');
        uit.opslag = true;
        await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt']);
        uit.versleutelen = true;
        const klein = new Response(new Blob(['proef']).stream().pipeThrough(new CompressionStream('gzip')));
        uit.inpakken = (await klein.arrayBuffer()).byteLength > 0;
        // via een leeg kader, dus buiten het slot in het scherm om: dit controleert de browser zelf
        const kader = document.body.appendChild(document.createElement('iframe'));
        uit.internet = await kader.contentWindow
          .fetch('https://ladescan.ladescan-worker.workers.dev/status', { mode: 'no-cors' })
          .then(() => true, () => false);
      } catch (e) {
        uit.fout = String(e);
      }
      window.chrome.webview.postMessage('uitslag ' + JSON.stringify(uit));
    })()
    )"

    static Start(bestand) {
        this.Bestand := bestand
        SetTimer () => Rooktest.Klaar("te lang gewacht", 2), this.Runner ? -150000 : -60000
    }
    static Bericht(tekst) {
        if tekst = "klaar" && this.Bijwerken
            SetTimer(() => this.Klaar(Update.Proef(), 0), -1)
        else if tekst = "klaar" && !this.Runner
            Venster.Wv.ExecuteScriptAsync(this.Js)
        else if InStr(tekst, "uitslag ") = 1 {
            vol := WinGetMinMax(Venster.Gui.Hwnd) = 1 ? "true" : "false"
            this.Klaar(this.Runner ? SubStr(tekst, 9) : '{"schermvullend":' vol "," SubStr(tekst, 10), 0)
        }
    }
    static Klaar(tekst, code) {
        FileOpen(this.Bestand, "w", "UTF-8-RAW").Write(tekst)
        Venster.Sluit(code, this.Wissen ? "wissen en stoppen" : "")
    }
}

if A_Args.Length >= 2 && A_Args[1] = "/rooktest" {
    Rooktest.Wissen := A_Args.Length = 3 && A_Args[3] = "/wissen"
    if A_Args.Length = 4 && A_Args[3] = "/update"
        Rooktest.Bijwerken := true, Update.Bron := A_Args[4]
    if A_Args.Length >= 3 && (A_Args[3] = "/runner" || A_Args[3] = "/overzicht" || A_Args[3] = "/parameters") {
        if A_Args[3] != "/runner"
            Rooktest.Proef := SubStr(A_Args[3], 2)
        Rooktest.Runner := true, Runner.Exe := "NepPharmacom.exe", Runner.CodeNaam := "inlog-proef.bin"
        Runner.WisCode()
        ; de proef legt het overzicht naast de uitslag
        SplitPath A_Args[2], , &RapportMap
        if A_Args.Length = 4 {
            DirCreate AppMap
            Runner.Koppelingen := [A_Args[4]]
            Runner.BewaarCode("Xx")
        }
    }
    Rooktest.Start(A_Args[2])
} else
    EenLadescan()
; de vorige versie, na bijwerken
try FileDelete Update.Map "\oud.exe"
try
    Venster.Open()
catch as fout {
    if Rooktest.Bestand != ""
        Rooktest.Klaar("fout: " fout.Message " (" fout.What " regel " fout.Line ")", 1)
    else {
        MsgBox "Ladescan kan het venster niet openen.`n`n" fout.Message
            . "`n`nControleer of Microsoft Edge WebView2 op deze pc staat.", "Ladescan voor pc", "Icon!"
        ExitApp 1
    }
}
