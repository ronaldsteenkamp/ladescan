; =====================================================================
; Ladescan voor pc: een venster (WebView2) om het meegeleverde scherm.
;
; Het scherm zit in de .exe en wordt uitgepakt in %LOCALAPPDATA%\Ladescan.
; Er wordt geen website geladen: pc.ladescan.example is geen bestaand adres,
; maar een naam die WebView2 naar die map laat wijzen. Een https-naam is
; nodig, omdat versleutelen en bewaren in de browser anders niet mag.
;
; /rooktest <bestand>: start, controleert of het scherm en het koppelen
; werken, schrijft de uitslag weg en sluit (voor de bouw op GitHub).
; =====================================================================
#Requires AutoHotkey v2.0 64-bit
#SingleInstance Ignore
#NoTrayIcon
#Include bouw\scherm.ahk
#Include lib\WebView2\WebView2.ahk
;@Ahk2Exe-SetName Ladescan voor pc
;@Ahk2Exe-SetDescription Ladescan voor pc
;@Ahk2Exe-SetMainIcon ..\public\favicon.ico

global Herkomst := "pc.ladescan.example"
global AppMap := EnvGet("LOCALAPPDATA") "\Ladescan"

; Rechtstreeks koppelen: geef de telefoon het echte adres op het eigen netwerk (niet elke telefoon kan een
; .local-naam opzoeken). Verder zo min mogelijk eigen verkeer van de browser.
global BrowserOpties := "--disable-features=WebRtcHideLocalIpsWithMdns,msSmartScreenProtection"
    . " --disable-background-networking --disable-component-update --disable-domain-reliability --disable-sync --no-pings"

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
        g.Show("w1160 h800")

        this.Wvc := WebView2.CreateControllerAsync(g.Hwnd, { AdditionalBrowserArguments: BrowserOpties },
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
        this.Wv.Navigate("https://" Herkomst "/index.html")
    }

    ; Eerst de browser sluiten, en pas via een timer stoppen: afsluiten midden in een bericht van WebView2
    ; laat het programma vastlopen
    static Sluit(code) => SetTimer(() => Venster.Stop(code), -50)
    static Stop(code) {
        this.Registraties := []
        if this.Wvc
            try this.Wvc.Close()
        this.Wv := "", this.Wvc := ""
        ExitApp code
    }
}

; Het venster toont alleen het eigen scherm, nooit een website
AlleenEigenScherm(wv, args) {
    if InStr(args.Uri, "https://" Herkomst "/") != 1
        args.Cancel := true
}

Bericht(wv, args) {
    try tekst := args.TryGetWebMessageAsString()
    catch
        return
    if Rooktest.Bestand != ""
        Rooktest.Bericht(tekst)
}

; ---------------------------------------------------------------------
class Rooktest {
    static Bestand := ""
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
        const a = new RTCPeerConnection({ iceServers: [] }), b = new RTCPeerConnection({ iceServers: [] });
        const kanaal = a.createDataChannel('x');
        const open = new Promise((ok) => (kanaal.onopen = () => ok(true)));
        const klaar = (p) => new Promise((ok) => {
          const kijk = () => p.iceGatheringState === 'complete' && ok();
          p.onicegatheringstatechange = kijk;
          kijk();
        });
        await a.setLocalDescription(await a.createOffer());
        await klaar(a);
        uit.eigenAdres = /typ host/.test(a.localDescription.sdp) && !/\.local /.test(a.localDescription.sdp);
        await b.setRemoteDescription(a.localDescription);
        await b.setLocalDescription(await b.createAnswer());
        await klaar(b);
        await a.setRemoteDescription(b.localDescription);
        uit.koppelen = await Promise.race([open, new Promise((ok) => setTimeout(() => ok(false), 15000))]);
        a.close();
        b.close();
      } catch (e) {
        uit.fout = String(e);
      }
      window.chrome.webview.postMessage('uitslag ' + JSON.stringify(uit));
    })()
    )"

    static Start(bestand) {
        this.Bestand := bestand
        SetTimer () => Rooktest.Klaar("te lang gewacht", 2), -60000
    }
    static Bericht(tekst) {
        if tekst = "klaar"
            Venster.Wv.ExecuteScriptAsync(this.Js)
        else if InStr(tekst, "uitslag ") = 1
            this.Klaar(SubStr(tekst, 9), 0)
    }
    static Klaar(tekst, code) {
        FileOpen(this.Bestand, "w", "UTF-8-RAW").Write(tekst)
        Venster.Sluit(code)
    }
}

if A_Args.Length = 2 && A_Args[1] = "/rooktest"
    Rooktest.Start(A_Args[2])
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
