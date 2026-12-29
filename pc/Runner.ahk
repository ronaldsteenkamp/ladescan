; =====================================================================
; Autorunner, het deel dat Pharmacom Classic (AniTa) leest en bedient.
; Alle beslissingen zitten in het scherm (src/pc/runner); hier staan alleen de handen, de ogen en de sloten:
;  - er is precies één AniTa-venster; het blijft op de achtergrond en de toetsen gaan rechtstreeks naar dat venster,
;    dus de gebruiker kan in een ander programma doorwerken;
;  - komt Pharmacom naar voren (iemand gebruikt het), of Pause: er gaat geen toets meer uit tot er opnieuw op een knop
;    is geklikt;
;  - alleen toetsen van de vaste lijst; W (wijzigen) alleen als {W}, en alleen als F10 de vorige toets was;
;  - Pharmacom starten en inloggen kan alleen als de gebruiker zijn code heeft bewaard. De code staat versleuteld door
;    Windows (alleen voor dit Windows-account) in inlog.bin en gaat nooit terug naar het scherm.
; Opdrachten komen binnen als "runner <nummer> <wat> <rest>"; elk krijgt één antwoord.
; =====================================================================
class Runner {
    static Exe := "Anita.exe", Hwnd := 0, Vlak := 0, Actief := false, Geraakt := false, Nood := false
    static Haak := 0, Melder := 0, Vorige := "", Rij := []
    static CodeNaam := "inlog.bin", Koppelingen := [A_Desktop "\Pharmacom Classic.lnk", A_DesktopCommon "\Pharmacom Classic.lnk"]
    static CodeBestand => AppMap "\" this.CodeNaam

    static Doe(tekst) {
        d := StrSplit(tekst, " ", , 4)
        if d.Length < 3 || !IsInteger(d[2])
            return
        try
            uit := '"ok":true' this.Voer(d[3], d.Length > 3 ? d[4] : "")
        catch as f {
            this.Einde()
            uit := '"ok":false,"fout":"' (RegExMatch(f.Message, "^[a-z_]+$") ? f.Message : "techniek") '"'
        }
        if Venster.Wv
            Venster.Wv.PostWebMessageAsString('{"runner":' Integer(d[2]) "," uit "}")
    }

    static Voer(wat, rest) {
        switch wat {
            case "profiel":
                b := FileExist(AppMap "\pharmacom.json") ? FileRead(AppMap "\pharmacom.json", "RAW") : Buffer(0)
                return ',"profiel":"' (b.Size ? Beeld.Base64(b.Ptr, b.Size) : "") '"'
            case "begin": return ',"gestart":' (this.Start() ? "true" : "false")
            case "inlog": this.LogIn()
            case "sluit": this.Sluit()
            case "codestaat": return ',"code":' (FileExist(this.CodeBestand) ? "true" : "false")
            case "codebewaar": this.BewaarCode(rest)
            case "codewis": this.WisCode()
            case "einde": this.Einde()
            case "wacht":
                ms := Min(Max(Integer(rest), 0), 5000)
                if ms > 100
                    Sleep ms
                else
                    loop ms // 10
                        this.Rust(10)
                this.Controle()
            case "beeld", "beeldkleur":
                if !RegExMatch(rest, "^(\d{1,9}) (\d{1,4})$", &m)
                    throw Error("techniek")
                return Kijker.Kijk(this.Hwnd, wat = "beeldkleur", Integer(m[1]), Min(Integer(m[2]), 1000))
            case "letters", "letterskleur":
                if !RegExMatch(rest, "^(\d{1,2}) (\d{1,2}) ([\w ]{1,40})$", &m)
                    throw Error("techniek")
                return Beeld.Letters(Integer(m[1]), Integer(m[2]), m[3], , , wat = "letterskleur")
            case "toets": this.Toets(rest)
            case "overzichtbegin": Nieuw.Begin()
            case "overzichtklaar": return Nieuw.Klaar()
            default:
                if InStr(wat, "nieuw") != 1
                    throw Error("techniek")
                return Nieuw.Voer(wat, rest)
        }
        return ""
    }

    static Vensters() {
        gevonden := []
        for h in WinGetList("ahk_exe " this.Exe)
            try {
                if WinGetTitle(h) != "" && DllCall("IsWindowVisible", "ptr", h)
                    gevonden.Push(h)
            }
        return gevonden
    }

    ; Geeft true als Pharmacom dicht was en nu is gestart
    static Start() {
        gestart := false
        gevonden := this.Vensters()
        if !gevonden.Length && FileExist(this.CodeBestand) {
            gevonden := this.Open()
            gestart := true
        }
        if gevonden.Length != 1
            throw Error(gevonden.Length ? "meer_vensters" : "geen_venster")
        this.Hwnd := gevonden[1]
        ; de toetsen gaan naar het tekstvlak in het venster; alleen het nagemaakte Pharmacom heeft dat niet
        this.Vlak := DllCall("FindWindowExW", "ptr", this.Hwnd, "ptr", 0, "wstr", "AniTa", "ptr", 0, "ptr")
        if !this.Vlak {
            if this.Exe = "Anita.exe"
                throw Error("techniek")
            this.Vlak := this.Hwnd
        }
        ; stond Pharmacom vooraan, dan heeft Windows even nodig om te wisselen
        voor := WinActive(this.Hwnd)
        if voor
            WinActivate Venster.Gui.Hwnd
        this.LaatLos()
        Sleep voor || gestart ? 300 : 30
        this.Nood := false
        this.Geraakt := false
        this.Vorige := ""
        ; EVENT_SYSTEM_FOREGROUND van alleen het proces van Pharmacom: ook als het maar heel even naar voren kwam
        if !this.Melder
            this.Melder := CallbackCreate((*) => Runner.Geraakt := true, , 7)
        this.Haak := DllCall("SetWinEventHook", "uint", 3, "uint", 3, "ptr", 0, "ptr", this.Melder,
            "uint", WinGetPID(this.Hwnd), "uint", 0, "uint", 0, "ptr")
        if !this.Haak
            throw Error("techniek")
        this.Actief := true
        DllCall("winmm\timeBeginPeriod", "uint", 1)
        this.Controle()
        Hotkey "*Pause", (*) => Runner.Nood := true, "On"
        return gestart
    }

    ; Opent de gewone snelkoppeling en zet daarna het venster van de gebruiker weer vooraan
    static Open() {
        pad := ""
        for k in this.Koppelingen
            if pad = "" && FileExist(k) {
                FileGetShortcut k, &doel
                if SubStr(doel, -StrLen(this.Exe) - 1) = "\" this.Exe
                    pad := k
            }
        if pad = ""
            throw Error("geen_snelkoppeling")
        vorig := WinExist("A")
        ; Windows laat Pharmacom dan niet vooraan komen; en zodra het venster er is, gaat het achter alle andere
        DllCall("LockSetForegroundWindow", "uint", 1)
        try {
            Run '"' pad '"'
            rustig := 0, achter := 0, eind := A_TickCount + 20000
            while A_TickCount < eind {
                Sleep 15
                gevonden := this.Vensters()
                if !gevonden.Length
                    continue
                h := gevonden[1], voor := WinActive(h)
                if voor
                    try WinActivate (vorig && WinExist(vorig)) ? vorig : Venster.Gui.Hwnd
                if voor || achter != h
                    this.NaarAchter(h), achter := h, rustig := A_TickCount
                ; pas verder als het al even op de achtergrond staat
                else if A_TickCount - rustig > 1000
                    return gevonden
            }
            throw Error("start_niet")
        } finally
            DllCall("LockSetForegroundWindow", "uint", 2)
    }

    ; Achter alle andere vensters, zonder het actief te maken, te verplaatsen of van maat te veranderen
    static NaarAchter(h) => DllCall("SetWindowPos", "ptr", h, "ptr", 1, "int", 0, "int", 0, "int", 0, "int", 0, "uint", 0x13)

    ; Hield Windows Pharmacom bij het starten op de achtergrond, dan denkt het zelf nog dat het vooraan staat. Bij de eerste
    ; letter (Druk koppelt dan even) springt het alsnog naar voren. Daarom die stand eerst weghalen; wat de gebruiker vooraan
    ; heeft, blijft vooraan.
    static LaatLos() {
        hun := DllCall("GetWindowThreadProcessId", "ptr", this.Hwnd, "ptr", 0, "uint"), ik := DllCall("GetCurrentThreadId", "uint")
        b := Buffer(72, 0), NumPut("uint", 72, b)
        if !DllCall("GetGUIThreadInfo", "uint", hun, "ptr", b) || !NumGet(b, 8, "ptr") || WinActive(this.Hwnd)
            return
        if !DllCall("AttachThreadInput", "uint", ik, "uint", hun, "int", true)
            return
        DllCall("SetActiveWindow", "ptr", Venster.Gui.Hwnd)
        DllCall("AttachThreadInput", "uint", ik, "uint", hun, "int", false)
    }

    static LogIn() {
        code := this.LeesCode()
        loop parse code {
            this.Controle()
            ; Pharmacom let hier op hoofdletters, dus Shift en Caps Lock moeten precies kloppen
            this.Druk(Ord(StrUpper(A_LoopField)), RegExMatch(A_LoopField, "[A-Z]") > 0, true)
        }
        this.Controle()
    }

    ; J op de vraag "Afsluiten Pharmacom (J/N)"; het scherm vraagt dit alleen als die vraag er staat
    static Sluit() {
        this.Controle()
        try this.Druk(Ord("J"))
        if !WinWaitClose(this.Hwnd, , 15)
            throw Error("blijft_open")
        this.Einde()
    }

    static BewaarCode(code) {
        if !RegExMatch(code, "^[0-9A-Za-z]{2}$")
            throw Error("code")
        b := Buffer(2)
        StrPut(code, b, 2, "UTF-8")
        dicht := this.Kluis("CryptProtectData", b)
        f := FileOpen(this.CodeBestand, "w")
        f.RawWrite(dicht)
        f.Close()
    }
    static LeesCode() {
        try code := StrGet(this.Kluis("CryptUnprotectData", FileRead(this.CodeBestand, "RAW")), 2, "UTF-8")
        catch
            throw Error("code")
        if !RegExMatch(code, "^[0-9A-Za-z]{2}$")
            throw Error("code")
        return code
    }
    static WisCode() {
        if FileExist(this.CodeBestand)
            FileDelete this.CodeBestand
    }
    ; Versleutelen door Windows zelf, met een sleutel die bij dit Windows-account hoort
    static Kluis(wat, b) {
        bron := Buffer(16, 0), uit := Buffer(16, 0)
        NumPut("uint", b.Size, bron, 0), NumPut("ptr", b.Ptr, bron, 8)
        if !DllCall("crypt32\" wat, "ptr", bron, "ptr", 0, "ptr", 0, "ptr", 0, "ptr", 0, "uint", 1, "ptr", uit)
            throw Error("code")
        n := NumGet(uit, 0, "uint"), p := NumGet(uit, 8, "ptr")
        k := Buffer(n)
        DllCall("RtlMoveMemory", "ptr", k, "ptr", p, "uptr", n)
        DllCall("LocalFree", "ptr", p)
        return k
    }

    static Einde() {
        was := this.Actief
        this.Actief := false
        Kijker.Weg()
        if this.Haak
            DllCall("UnhookWinEvent", "ptr", this.Haak), this.Haak := 0
        if !was
            return
        DllCall("winmm\timeEndPeriod", "uint", 1)
        try Hotkey "*Pause", "Off"
        ; niet naar voren springen: de gebruiker kan ergens anders aan het typen zijn
        if !WinActive(Venster.Gui.Hwnd)
            try Venster.Gui.Flash()
    }

    ; Sleep van AutoHotkey rondt af op 16 ms. Daarna komen de noodstop en Pharmacom dat naar voren komt meteen aan de beurt.
    static Rust(ms) {
        DllCall("Sleep", "uint", ms)
        Sleep -1
    }

    static Controle() {
        if !this.Actief
            throw Error("niet_begonnen")
        if this.Nood
            throw Error("noodstop")
        if !WinExist(this.Hwnd) || !DllCall("IsWindow", "ptr", this.Vlak)
            throw Error("weg")
        if this.Geraakt || WinActive(this.Hwnd)
            throw Error("aangeraakt")
        if WinGetMinMax(this.Hwnd) = -1
            throw Error("geminimaliseerd")
        if !DllCall("IsWindowEnabled", "ptr", this.Hwnd)
            throw Error("melding")
    }

    ; Dezelfde lijst als TOETS in src/pc/runner/profiel.ts. Een losse W mag nooit: op het artikelscherm is dat Website. Alleen
    ; {W}, direct na F10. Of de vraag van F10 dan echt op het scherm staat, kijkt het scherm na (src/pc/runner/parameters.ts).
    static Toets(t) {
        if !RegExMatch(t, "^(\+\{F2\}|\{F8\}|\{F10\}|\{W\}|\{ENTER\}|\{ESC\}|[0-9A-Z]{1,6})$") || t == "W" || (t = "{W}" && this.Vorige != "{F10}")
            throw Error("toets")
        this.Vorige := t
        this.Controle()
        switch t {
            case "+{F2}": this.Druk(0x71, true)
            case "{F8}": this.Druk(0x77)
            case "{F10}":
                this.Druk(0x79)
                this.GeenMenu()
            case "{W}": this.Druk(Ord("W"), true, true)
            case "{ENTER}": this.Druk(0x0D)
            case "{ESC}": this.Druk(0x1B)
            default:
                loop parse t {
                    this.Controle()
                    ; letters altijd als hoofdletter: "hi" kent Pharmacom niet
                    letter := !IsDigit(A_LoopField)
                    this.Druk(Ord(A_LoopField), letter, letter)
                }
        }
        this.Controle()
    }

    ; Doet Pharmacom zelf niets met F10, dan opent Windows er de menubalk mee; dan mag er geen toets meer uit
    static GeenMenu() {
        b := Buffer(72, 0), NumPut("uint", 72, b)
        hun := DllCall("GetWindowThreadProcessId", "ptr", this.Hwnd, "ptr", 0, "uint")
        ; 0x1C: er staat een menu open of het venster wordt versleept
        if DllCall("GetGUIThreadInfo", "uint", hun, "ptr", b) && NumGet(b, 4, "uint") & 0x1C
            throw Error("menu")
    }

    ; Eén toets, alleen naar het venster van Pharmacom. Pharmacom vraagt Windows of Shift is ingedrukt; die stand geldt
    ; per programma en is alleen aan te passen zolang de twee aan elkaar gekoppeld zijn.
    static Druk(vk, shift := false, precies := false) {
        ik := DllCall("GetCurrentThreadId", "uint"), hun := DllCall("GetWindowThreadProcessId", "ptr", this.Vlak, "ptr", 0, "uint")
        stand := shift || precies, caps := 0
        if stand
            this.LaatLos()
        if stand && !DllCall("AttachThreadInput", "uint", ik, "uint", hun, "int", true)
            throw Error("techniek")
        try {
            if shift {
                this.Bericht(0x10, true)
                this.Rust(15)
            }
            if stand
                caps := this.ZetShift(shift, precies ? 0 : -1)
            ; 15 is in het echte Pharmacom genoeg (gemeten op 27-12-2026); komt een toets toch niet aan, dan ziet het scherm dat
            ; Windows houdt de volgorde vast: een volgende toets hoeft niet te wachten tot deze is losgelaten.
            this.Bericht(vk, true)
            this.Rust(15)
            this.Bericht(vk, false)
        } finally {
            if shift
                this.Bericht(0x10, false)
            if stand
                this.Rust(15)
            if stand {
                this.ZetShift(false, caps)
                DllCall("AttachThreadInput", "uint", ik, "uint", hun, "int", false)
            }
        }
    }
    static Bericht(vk, neer) {
        ; F10 is voor Windows een systeemtoets en komt met een eigen bericht: WM_SYSKEYDOWN en WM_SYSKEYUP
        soort := (vk = 0x79 ? 0x104 : 0x100) + (neer ? 0 : 1)
        l := 1 | (DllCall("MapVirtualKeyW", "uint", vk, "uint", 0, "uint") << 16) | (neer ? 0 : 0xC0000000)
        if !DllCall("PostMessageW", "ptr", this.Vlak, "uint", soort, "ptr", vk, "ptr", l)
            throw Error("weg")
    }
    ; caps: 0 of 1 zet Caps Lock voor Pharmacom uit of aan, -1 laat hem zo. Geeft terug hoe hij stond.
    static ZetShift(neer, caps := -1) {
        b := Buffer(256, 0)
        DllCall("GetKeyboardState", "ptr", b)
        was := NumGet(b, 0x14, "uchar") & 1
        NumPut("uchar", neer ? 0x80 : 0, b, 0x10), NumPut("uchar", neer ? 0x80 : 0, b, 0xA0)
        if caps >= 0
            NumPut("uchar", caps, b, 0x14)
        DllCall("SetKeyboardState", "ptr", b)
        return was
    }
}

; Kijkt mee met het venster en geeft alleen door wat er is veranderd, in stroken van 16 beeldpunten hoog (BAND in
; src/pc/runner/schermlezer.ts). Een heel venster in kleur is 8 MB; dat elke keer doorgeven en uitpakken kostte ruim een halve seconde.
class Kijker {
    static Band := 16, Nr := 0, W := 0, H := 0, Kleur := false, Dc := 0, Dg := 0, Bk := 0, Bg := 0, Pk := 0, Pg := 0, Vorig := 0

    ; nr: het laatste beeld dat het scherm heeft; ms: zo lang wachten tot er iets verandert
    static Kijk(hwnd, kleur, nr, ms) {
        eind := A_TickCount + ms
        loop {
            Runner.Controle()
            banden := this.Neem(hwnd, kleur, nr)
            if banden.Length || A_TickCount >= eind
                return this.Antwoord(banden)
            Runner.Rust(10)
        }
    }

    ; Neemt het venster over en geeft de stroken die anders zijn dan in beeld nr; kent hij dat niet, dan alle
    static Neem(hwnd, kleur, nr) {
        rc := Buffer(16)
        if !DllCall("GetWindowRect", "ptr", hwnd, "ptr", rc)
            throw Error("weg")
        w := NumGet(rc, 8, "int") - NumGet(rc, 0, "int"), h := NumGet(rc, 12, "int") - NumGet(rc, 4, "int")
        if w < 100 || h < 100 || w > 8000 || h > 5000
            throw Error("techniek")
        alles := !nr || nr != this.Nr || w != this.W || h != this.H || kleur != this.Kleur || !this.Dc
        if w != this.W || h != this.H || !this.Dc
            this.Maak(w, h)
        this.Kleur := kleur
        ; Overnemen wat Windows al van het venster heeft, ook als er iets overheen ligt. Niet PrintWindow: dan tekent
        ; Pharmacom zich elke keer opnieuw en knippert het.
        bron := DllCall("GetWindowDC", "ptr", hwnd, "ptr")
        if !bron
            throw Error("beeld")
        gelukt := DllCall("BitBlt", "ptr", this.Dc, "int", 0, "int", 0, "int", w, "int", h, "ptr", bron, "int", 0, "int", 0, "uint", 0xCC0020)
        DllCall("ReleaseDC", "ptr", hwnd, "ptr", bron)
        DllCall("GdiFlush")
        if !gelukt
            throw Error("beeld")
        banden := []
        loop (h + this.Band - 1) // this.Band {
            y := (A_Index - 1) * this.Band, n := Min(this.Band, h - y) * w * 4
            if alles || DllCall("ntdll\RtlCompareMemory", "ptr", this.Pk + y * w * 4, "ptr", this.Vorig.Ptr + y * w * 4, "uptr", n, "uptr") != n
                banden.Push(A_Index - 1)
        }
        return banden
    }

    static Antwoord(banden) {
        w := this.W, stap := this.Kleur ? w * 4 : (w + 3) & ~3, lijst := "", totaal := 0
        for b in banden
            lijst .= (A_Index > 1 ? "," : "") b, totaal += Min(this.Band, this.H - b * this.Band)
        tekst := ""
        if totaal {
            if !this.Kleur {
                for b in banden
                    if !DllCall("BitBlt", "ptr", this.Dg, "int", 0, "int", b * this.Band, "int", w, "int", Min(this.Band, this.H - b * this.Band), "ptr", this.Dc, "int", 0, "int", b * this.Band, "uint", 0xCC0020)
                        throw Error("beeld")
                DllCall("GdiFlush")
            }
            uit := Buffer(totaal * stap), k := 0
            for b in banden {
                y := b * this.Band, n := Min(this.Band, this.H - y)
                DllCall("RtlMoveMemory", "ptr", uit.Ptr + k, "ptr", (this.Kleur ? this.Pk : this.Pg) + y * stap, "uptr", n * stap)
                DllCall("RtlMoveMemory", "ptr", this.Vorig.Ptr + y * w * 4, "ptr", this.Pk + y * w * 4, "uptr", n * w * 4)
                k += n * stap
            }
            tekst := Beeld.Base64(uit.Ptr, uit.Size), this.Nr++
        }
        return ',"nr":' this.Nr ',"breed":' w ',"hoog":' this.H ',"stap":' stap (this.Kleur ? ',"kleur":true' : "") ',"banden":[' lijst '],"px":"' tekst '"'
    }

    static Maak(w, h) {
        this.Weg()
        scherm := DllCall("GetDC", "ptr", 0, "ptr")
        this.Dc := DllCall("CreateCompatibleDC", "ptr", scherm, "ptr"), this.Dg := DllCall("CreateCompatibleDC", "ptr", scherm, "ptr")
        DllCall("ReleaseDC", "ptr", 0, "ptr", scherm)
        this.Bk := Beeld.Dib(w, h, 32, &pk), this.Bg := Beeld.Dib(w, h, 8, &pg)
        if !this.Bk || !this.Bg {
            this.Weg()
            throw Error("techniek")
        }
        DllCall("SelectObject", "ptr", this.Dc, "ptr", this.Bk, "ptr"), DllCall("SelectObject", "ptr", this.Dg, "ptr", this.Bg, "ptr")
        this.Pk := pk, this.Pg := pg, this.W := w, this.H := h, this.Vorig := Buffer(w * h * 4, 0)
    }

    ; Er blijft geen beeld van Pharmacom in het geheugen staan als de ronde klaar is
    static Weg() {
        for d in [this.Dc, this.Dg]
            if d
                DllCall("DeleteDC", "ptr", d)
        for b in [this.Bk, this.Bg]
            if b
                DllCall("DeleteObject", "ptr", b)
        this.Dc := this.Dg := this.Bk := this.Bg := this.Pk := this.Pg := this.Vorig := this.W := this.H := 0
    }
}

; Beelden in grijstinten, als tekst voor het scherm
class Beeld {
    ; Het hele venster in één keer; voor Pharmacom Nieuw
    static Venster(hwnd, kleur := false) {
        rc := Buffer(16)
        if !DllCall("GetWindowRect", "ptr", hwnd, "ptr", rc)
            throw Error("weg")
        w := NumGet(rc, 8, "int") - NumGet(rc, 0, "int"), h := NumGet(rc, 12, "int") - NumGet(rc, 4, "int")
        if w < 100 || h < 100 || w > 8000 || h > 5000
            throw Error("techniek")
        ; Overnemen wat Windows al van het venster heeft, ook als er iets overheen ligt. Niet PrintWindow: dan tekent
        ; Pharmacom zich elke keer opnieuw en knippert het.
        bron := DllCall("GetWindowDC", "ptr", hwnd, "ptr")
        if !bron
            throw Error("beeld")
        try
            return this.Maak(w, h, (dc) => DllCall("BitBlt", "ptr", dc, "int", 0, "int", 0, "int", w, "int", h, "ptr", bron, "int", 0, "int", 0, "uint", 0xCC0020), kleur)
        finally
            DllCall("ReleaseDC", "ptr", hwnd, "ptr", bron)
    }

    ; van ! tot en met ~ naast elkaar op zwart. Pharmacom Nieuw tekent vette letters van een vaste maat op een grondlijn.
    ; Voor Classic vier stroken onder elkaar: wit en lichtgrijs zoals Windows het zelf doet, en wit met gewone en met
    ; ClearType-randen. Windows maakt lichtgrijs anders glad dan wit; zonder die stroken was een D of n soms onleesbaar.
    static Letters(cb, ch, naam, maat := 0, grondlijn := 0, inKleur := false) {
        soorten := maat ? [[4, 0xFFFFFF]] : [[0, 0xFFFFFF], [0, 0xC0C0C0], [4, 0xFFFFFF], [5, 0xFFFFFF]]
        teken(dc) {
            DllCall("SetBkMode", "ptr", dc, "int", 1)
            if maat
                DllCall("SetTextAlign", "ptr", dc, "uint", 24)
            for n, soort in soorten {
                f := DllCall("CreateFontW", "int", maat ? -maat : ch, "int", maat ? 0 : cb, "int", 0, "int", 0, "int", maat ? 700 : 400, "uint", 0, "uint", 0, "uint", 0,
                    "uint", 0, "uint", 0, "uint", 0, "uint", soort[1], "uint", 0, "wstr", naam, "ptr")
                oud := DllCall("SelectObject", "ptr", dc, "ptr", f, "ptr")
                DllCall("SetTextColor", "ptr", dc, "uint", soort[2])
                loop 94
                    DllCall("TextOutW", "ptr", dc, "int", (A_Index - 1) * cb, "int", (n - 1) * ch + grondlijn, "wstr", Chr(32 + A_Index), "int", 1)
                DllCall("SelectObject", "ptr", dc, "ptr", oud, "ptr")
                DllCall("DeleteObject", "ptr", f)
            }
            return true
        }
        return this.Maak(cb * 94, ch * soorten.Length, teken, inKleur)
    }

    ; Windows rekent kleur maar grof om naar grijs: een gekleurde regel van Pharmacom Nieuw of Stamgegevens is dan niet te lezen. Met
    ; inKleur gaat het beeld in kleur door (4 bytes per beeldpunt) en rekent het scherm het zelf om.
    static Maak(w, h, teken, inKleur := false) {
        scherm := DllCall("GetDC", "ptr", 0, "ptr")
        kleur := DllCall("CreateCompatibleDC", "ptr", scherm, "ptr"), grijs := DllCall("CreateCompatibleDC", "ptr", scherm, "ptr")
        bk := this.Dib(w, h, 32, &pk), bg := this.Dib(w, h, 8, &pg)
        try {
            if !bk || !bg
                throw Error("techniek")
            ok := DllCall("SelectObject", "ptr", kleur, "ptr", bk, "ptr"), og := DllCall("SelectObject", "ptr", grijs, "ptr", bg, "ptr")
            gelukt := teken(kleur) && DllCall("BitBlt", "ptr", grijs, "int", 0, "int", 0, "int", w, "int", h, "ptr", kleur, "int", 0, "int", 0, "uint", 0xCC0020)
            DllCall("GdiFlush")
            stap := inKleur ? w * 4 : (w + 3) & ~3
            tekst := gelukt ? this.Base64(inKleur ? pk : pg, stap * h) : ""
            DllCall("SelectObject", "ptr", kleur, "ptr", ok), DllCall("SelectObject", "ptr", grijs, "ptr", og)
            if !gelukt
                throw Error("beeld")
            return ',"breed":' w ',"hoog":' h ',"stap":' stap (inKleur ? ',"kleur":true' : "") ',"px":"' tekst '"'
        } finally {
            DllCall("DeleteObject", "ptr", bk), DllCall("DeleteObject", "ptr", bg)
            DllCall("DeleteDC", "ptr", kleur), DllCall("DeleteDC", "ptr", grijs)
            DllCall("ReleaseDC", "ptr", 0, "ptr", scherm)
        }
    }

    static Dib(w, h, bits, &p) {
        bi := Buffer(40 + 1024, 0)
        NumPut("uint", 40, "int", w, "int", -h, "ushort", 1, "ushort", bits, bi)
        loop 256
            NumPut("uint", (A_Index - 1) * 0x010101, bi, 36 + A_Index * 4)
        return DllCall("CreateDIBSection", "ptr", 0, "ptr", bi, "uint", 0, "ptr*", &p := 0, "ptr", 0, "uint", 0, "ptr")
    }

    static Base64(p, n) {
        DllCall("crypt32\CryptBinaryToStringW", "ptr", p, "uint", n, "uint", 0x40000001, "ptr", 0, "uint*", &len := 0)
        uit := Buffer(len * 2)
        if !DllCall("crypt32\CryptBinaryToStringW", "ptr", p, "uint", n, "uint", 0x40000001, "ptr", uit, "uint*", &len)
            throw Error("techniek")
        return StrGet(uit, "UTF-16")
    }
}
