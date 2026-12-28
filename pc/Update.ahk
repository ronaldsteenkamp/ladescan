; =====================================================================
; Installeren en bijwerken.
;  - installeren kopieert het programma naar je eigen Windows-account; beheerdersrechten zijn niet nodig;
;  - de updatecontrole haalt één klein bestand op (versie.txt: versienummer en controlewaarde) en stuurt niets mee;
;  - een nieuwe versie wordt alleen gemeld. Pas na een klik op Bijwerken wordt hij opgehaald, en hij wordt alleen
;    geplaatst als de controlewaarde (SHA-256) en het versienummer kloppen;
;  - in de stand Geen internet, en tijdens een ronde van de autorunner, gebeurt er niets.
; =====================================================================
class Update {
    static Bron := "https://github.com/ronaldsteenkamp/ladescan/releases", Klaar := "", Bezig := false
    static Map => AppMap "\programma"
    static Exe => this.Map "\Ladescan.exe"
    static Geinstalleerd => A_ScriptFullPath = this.Exe

    ; Opdracht van het scherm; het antwoord gaat als bericht terug
    static Doe(wat) {
        if wat = "staat"
            return this.Meld('"geinstalleerd":' (this.Geinstalleerd || !A_IsCompiled ? "true" : "false"))
        if this.Bezig || Runner.Actief
            return this.Meld('"staat":"bezig"')
        this.Bezig := true
        try {
            switch wat {
                case "zoek": this.Meld(this.Zoek() ? '"staat":"nieuw","versie":"' this.Klaar.versie '"' : '"staat":"actueel"')
                case "bijwerken":
                    this.Haal()
                    ; tijdens het ophalen kan er een ronde zijn gestart
                    if Runner.Actief
                        return this.Meld('"staat":"bezig"')
                    this.Zet(this.Map "\nieuw.exe")
                    Venster.Sluit(0, "programma")
                case "installeer":
                    this.Zet(A_ScriptFullPath)
                    Venster.Sluit(0, "programma")
            }
        } catch as e
            this.Meld('"staat":"fout","fout":"' (e.Message ~= "^(internet|controlewaarde|geen_internet)$" ? e.Message : "plaatsen") '"')
        finally
            this.Bezig := false
    }
    static Meld(json) {
        if Venster.Wv
            Venster.Wv.PostWebMessageAsString('{"programma":{' json '}}')
    }

    ; Is er een nieuwere versie? versie.txt hoort bij de laatste uitgave: "<versie> <controlewaarde>"
    static Zoek() {
        this.Klaar := ""
        x := this.Vraag(this.Bron "/latest/download/versie.txt", 20000)
        if !RegExMatch(x.ResponseText, "^(\d{1,4}\.\d{1,4}\.\d{1,4}) ([0-9a-f]{64})\s*$", &m)
            throw Error("internet")
        if VerCompare(m[1], AppVersie) <= 0
            return false
        this.Klaar := { versie: m[1], sha: m[2] }
        return true
    }

    ; Haalt de gevonden versie op en controleert hem; er is dan nog niets vervangen
    static Haal() {
        if !this.Klaar && !this.Zoek()
            throw Error("internet")
        x := this.Vraag(this.Bron "/download/v" this.Klaar.versie "/Ladescan.exe", 300000)
        DirCreate this.Map
        uit := this.Map "\nieuw.exe", inhoud := x.ResponseBody
        psa := ComObjValue(inhoud), maat := inhoud.MaxIndex() + 1
        if DllCall("oleaut32\SafeArrayAccessData", "ptr", psa, "ptr*", &p := 0)
            throw Error("plaatsen")
        try {
            f := FileOpen(uit, "w")
            f.RawWrite(p, maat), f.Close()
        } finally
            DllCall("oleaut32\SafeArrayUnaccessData", "ptr", psa)
        goed := false
        try goed := this.Sha256(uit) = this.Klaar.sha && VerCompare(FileGetVersion(uit), this.Klaar.versie) = 0
        if !goed {
            try FileDelete uit
            throw Error("controlewaarde")
        }
    }

    ; Zet dit bestand op de vaste plek. Een programma dat draait, mag wel een andere naam krijgen; lukt er iets niet,
    ; dan komt de oude versie terug.
    static Zet(bron) {
        eerste := !FileExist(this.Exe), klaar := this.Map "\nieuw.exe", oud := this.Map "\oud.exe"
        DirCreate this.Map
        if bron != klaar
            FileCopy bron, klaar, 1
        if !eerste
            FileMove this.Exe, oud, 1
        try FileMove klaar, this.Exe
        catch as e {
            if !eerste
                FileMove oud, this.Exe
            throw e
        }
        if eerste
            for map in [A_Desktop, A_Programs]
                FileCreateShortcut this.Exe, map "\Ladescan.lnk", this.Map, , "Ladescan voor pc"
    }

    ; Een verzoek zonder gegevens. Loopt naast het venster, zodat dat niet vastloopt op een traag netwerk.
    ; GitHub verwijst door naar een ander adres. WinHttp volgt dat; Msxml2.XMLHTTP weigert het (status 0).
    static Vraag(url, wacht) {
        if GeenInternet()
            throw Error("geen_internet")
        try {
            x := ComObject("WinHttp.WinHttpRequest.5.1")
            if p := this.Proxy(url)
                x.SetProxy(2, p.via, p.niet)
            x.SetTimeouts(15000, 15000, 30000, 30000)
            x.Open("GET", url, true)
            x.Send()
            eind := A_TickCount + wacht
            while !x.WaitForResponse(0) {
                if A_TickCount > eind {
                    x.Abort()
                    throw Error("internet")
                }
                Sleep 50
            }
            if x.Status != 200
                throw Error("internet")
            return x
        } catch
            throw Error("internet")
    }

    ; De proxy uit de instellingen van Windows; WinHttp kijkt daar zelf niet naar. Leeg = rechtstreeks.
    static Proxy(url) {
        ; WINHTTP_CURRENT_USER_IE_PROXY_CONFIG: zelf zoeken, adres van het script, vaste proxy, uitzonderingen
        c := Buffer(32, 0)
        if !DllCall("winhttp\WinHttpGetIEProxyConfigForCurrentUser", "ptr", c)
            return ""
        zelf := NumGet(c, 0, "int"), script := this.Tekst(c, 8), via := this.Tekst(c, 16), niet := this.Tekst(c, 24)
        if script != "" || (zelf && via = "") {
            ; WINHTTP_AUTOPROXY_OPTIONS: 2 = script van dit adres, 1 = zelf zoeken (via DHCP en DNS)
            o := Buffer(32, 0), i := Buffer(24, 0)
            NumPut("uint", script != "" ? 2 : 1, "uint", script != "" ? 0 : 3, "ptr", script != "" ? StrPtr(script) : 0, o)
            NumPut("int", 1, o, 28)
            if h := DllCall("winhttp\WinHttpOpen", "ptr", 0, "uint", 1, "ptr", 0, "ptr", 0, "uint", 0, "ptr") {
                if DllCall("winhttp\WinHttpGetProxyForUrl", "ptr", h, "wstr", url, "ptr", o, "ptr", i)
                    via := this.Tekst(i, 8), niet := this.Tekst(i, 16)
                DllCall("winhttp\WinHttpCloseHandle", "ptr", h)
            }
        }
        return via = "" ? "" : { via: via, niet: niet }
    }
    ; Leest een tekst waar Windows naar verwijst, en geeft het geheugen terug
    static Tekst(b, plek) {
        if !p := NumGet(b, plek, "ptr")
            return ""
        t := StrGet(p, "UTF-16")
        DllCall("GlobalFree", "ptr", p)
        return t
    }

    static Sha256(pad) {
        b := FileRead(pad, "RAW"), uit := Buffer(32, 0), tekst := ""
        ; 0x41: de vaste SHA-256 van Windows
        if DllCall("bcrypt\BCryptHash", "ptr", 0x41, "ptr", 0, "uint", 0, "ptr", b, "uint", b.Size, "ptr", uit, "uint", 32, "uint")
            throw Error("controlewaarde")
        loop 32
            tekst .= Format("{:02x}", NumGet(uit, A_Index - 1, "uchar"))
        return tekst
    }

    ; Voor de bouw op GitHub: zoeken, ophalen en plaatsen vanaf een eigen adres, zonder daarna te herstarten
    static Proef() {
        uit := ""
        try {
            uit := this.Zoek() ? "nieuw " this.Klaar.versie : "actueel"
            if this.Klaar {
                this.Haal()
                this.Zet(this.Map "\nieuw.exe")
                uit .= " geplaatst"
            }
        } catch as e
            uit .= (uit = "" ? "" : " ") "fout " e.Message
        return uit
    }
}

; Er draait hooguit één Ladescan, ook als er nog een los exemplaar in een andere map staat: twee autorunners
; tegelijk mag nooit. Een tweede haalt het open venster naar voren en stopt.
EenLadescan() {
    static slot := 0
    loop 20 {
        slot := DllCall("CreateMutexW", "ptr", 0, "int", 0, "wstr", "Local\LadescanVoorPc", "ptr")
        if A_LastError != 183
            return
        DllCall("CloseHandle", "ptr", slot)
        if h := WinExist("Ladescan voor pc ahk_class AutoHotkeyGUI") {
            WinActivate h
            ExitApp
        }
        Sleep 250
    }
    ExitApp
}
