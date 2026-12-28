; =====================================================================
; Pharmacom Nieuw (Java): alleen de Print- en filemanager, om het Inventarisatie-overzicht te downloaden.
;  - het venster blijft op de achtergrond. Klikt iemand het aan, dan gaat er geen toets meer uit;
;  - alleen toetsen van de vaste lijst; verwijderen zit daar niet bij;
;  - er komt nooit een beeld van een ander venster van Pharmacom Nieuw: daar kunnen patiëntgegevens in staan.
; =====================================================================
class Nieuw {
    static Exe := "javaw.exe", Titel := "Print- en filemanager", Hwnd := 0, Sinds := 0, Raam := 0, Stand := 0, Bestaand := Map()

    static Voer(wat, rest) {
        switch wat {
            case "nieuwopen": this.Open()
            case "nieuwbeeld":
                this.Controle()
                return Beeld.Venster(this.Hwnd, true)
            case "nieuwletters":
                if !RegExMatch(rest, "^(\d{1,2}) (\d{1,2}) (\d{1,2}) (\d{1,2}) ([\w ]{1,40})$", &m)
                    throw Error("techniek")
                return Beeld.Letters(Integer(m[1]), Integer(m[2]), m[5], Integer(m[3]), Integer(m[4]))
            case "nieuwtoets": this.Toets(rest)
            case "nieuwwacht": Sleep Min(Max(Integer(rest), 0), 5000)
            case "nieuwdicht":
                if !WinWaitClose(this.Hwnd, , 15)
                    throw Error("nieuw_blijft_open")
                this.Hwnd := 0, this.WeerKlein()
            default: throw Error("techniek")
        }
        return ""
    }

    static Vensters(klasse) {
        uit := []
        for h in WinGetList("ahk_class " klasse " ahk_exe " this.Exe)
            if DllCall("IsWindowVisible", "ptr", h)
                uit.Push(h)
        return uit
    }

    ; Staat Pharmacom Nieuw klaar? Geeft het hoofdvenster.
    static Hoofd() {
        ramen := []
        for h in this.Vensters("SunAwtFrame")
            if InStr(WinGetTitle(h), "Pharmacom") = 1
                ramen.Push(h)
        if ramen.Length != 1
            throw Error(ramen.Length ? "nieuw_meer" : "nieuw_dicht")
        for h in this.Vensters("SunAwtDialog") {
            this.InBeeld(h) ; anders kan de gebruiker het niet sluiten
            throw Error(WinGetTitle(h) = this.Titel ? "nieuw_printfile" : "nieuw_venster")
        }
        return ramen[1]
    }

    ; Van een geminimaliseerd Pharmacom Nieuw komt een nieuw venster ver buiten het scherm terecht, en daar tekent Windows
    ; niets. Daarom gaat het zolang open, achter alle andere vensters; daarna gaat het weer terug zoals het stond.
    static Groot(h) {
        if WinGetMinMax(h) != -1
            return
        this.Raam := h, this.Stand := Buffer(44, 0), NumPut("uint", 44, this.Stand)
        DllCall("GetWindowPlacement", "ptr", h, "ptr", this.Stand)
        DllCall("ShowWindow", "ptr", h, "int", 4)
        Runner.NaarAchter(h)
        loop 50 {
            if WinGetMinMax(h) != -1
                break
            Sleep 20
        }
        Sleep 200
    }
    static WeerKlein() {
        if this.Raam && WinExist(this.Raam) {
            NumPut("uint", 7, this.Stand, 8)
            DllCall("SetWindowPlacement", "ptr", this.Raam, "ptr", this.Stand)
        }
        this.Raam := 0
    }
    static InBeeld(h) {
        WinGetPos &x, &y, &b, &k, h
        l := SysGet(76), t := SysGet(77)
        if x < l || y < t || x + b > l + SysGet(78) || y + k > t + SysGet(79)
            DllCall("SetWindowPos", "ptr", h, "ptr", 0, "int", 0, "int", 0, "int", 0, "int", 0, "uint", 0x15)
    }

    static Open() {
        this.Hwnd := 0
        hoofd := this.Hoofd()
        SplitPath WinGetProcessPath(hoofd), , &jre
        if !FileExist(jre "\windowsaccessbridge-64.dll")
            throw Error("nieuw_koppeling")
        FileInstall "NieuwKlik.ahk", AppMap "\NieuwKlik.ahk", 1
        this.Groot(hoofd)
        Run '"' A_ScriptFullPath '" /script "' AppMap '\NieuwKlik.ahk" ' hoofd ' "' jre '"', , , &pid
        p := DllCall("OpenProcess", "uint", 0x1000, "int", 0, "uint", pid, "ptr")
        try {
            eind := A_TickCount + 20000
            while A_TickCount < eind {
                Sleep 20
                for h in this.Vensters("SunAwtDialog") {
                    ; elk ander venster: waarschijnlijk vraagt Pharmacom om in te loggen
                    if WinGetTitle(h) != this.Titel
                        throw Error("nieuw_slot")
                    this.Hwnd := h, this.Sinds := A_TickCount
                    this.InBeeld(h)
                    if this.Raam
                        Runner.NaarAchter(h)
                    ; Java maakt het venster pas even later het actieve
                    loop 150 {
                        if this.Actief()
                            break
                        Sleep 20
                    }
                    ; daarna krijgt het tekstvlak in dat venster pas het toetsenbord; een toets die eerder komt, raakt weg
                    Sleep 400
                    return
                }
                code := 259
                if p && DllCall("GetExitCodeProcess", "ptr", p, "uint*", &code) && code != 259 && code
                    throw Error(code = 3 ? "nieuw_slot" : "nieuw_koppeling")
            }
            throw Error("nieuw_open")
        } finally {
            if p
                DllCall("CloseHandle", "ptr", p)
            ; bij een fout staat er niets van ons open; het hulpje hoeft dan niet te blijven wachten
            if !this.Hwnd {
                try ProcessClose pid
                this.WeerKlein()
            }
        }
    }

    static Controle() {
        if !this.Hwnd || !WinExist(this.Hwnd)
            throw Error("nieuw_weg")
        ; Zit er niemand aan de pc, dan mag Java het venster van Windows zelf naar voren halen. Dat is geen probleem, tot
        ; iemand de muis of het toetsenbord gebruikt terwijl het vooraan staat.
        if WinActive(this.Hwnd) && A_TimeIdle < A_TickCount - this.Sinds
            throw Error("nieuw_aangeraakt")
        if !this.Actief()
            throw Error("nieuw_inactief")
    }

    ; Java neemt alleen toetsen aan in het venster dat daar het actieve is
    static Actief() {
        info := Buffer(72, 0), NumPut("uint", 72, info)
        draad := DllCall("GetWindowThreadProcessId", "ptr", this.Hwnd, "ptr", 0, "uint")
        return DllCall("GetGUIThreadInfo", "uint", draad, "ptr", info) && NumGet(info, 8, "ptr") = this.Hwnd
    }

    ; Dezelfde lijst als TOETS_NIEUW in src/pc/runner/profiel.ts
    static Toets(t) {
        static codes := Map("{F1}", 0x70, "{F8}", 0x77, "{ENTER}", 0x0D, "{DOWN}", 0x28, "D", 0x44, "J", 0x4A)
        if !codes.Has(t)
            throw Error("toets")
        this.Controle()
        vk := codes[t], l := 1 | (DllCall("MapVirtualKeyW", "uint", vk, "uint", 0, "uint") << 16)
        PostMessage 0x100, vk, l, , this.Hwnd
        Sleep 40
        try PostMessage 0x101, vk, l | 0xC0000000, , this.Hwnd
        catch
            if t != "{F8}" ; daarmee gaat het venster dicht
                throw Error("nieuw_weg")
    }

    ; Welke overzichten er al zijn, zodat straks duidelijk is welk bestand erbij kwam
    static Lijst() {
        uit := Map()
        loop files RapportMap "\LOG020*"
            uit[A_LoopFileName] := A_LoopFileTimeModified " " A_LoopFileSize
        return uit
    }
    static Begin() {
        this.Bestaand := this.Lijst()
        this.Hoofd() ; liever nu een melding dan pas als Pharmacom Classic klaar is
    }

    ; Het bestand dat erbij kwam, zodra het niet meer groeit en niemand het nog open heeft
    static Klaar() {
        vorige := ""
        loop 300 {
            for naam, stand in this.Lijst() {
                if this.Bestaand.Get(naam, "") == stand
                    continue
                if vorige != naam " " stand {
                    vorige := naam " " stand
                    break
                }
                try {
                    f := FileOpen(RapportMap "\" naam, "r-rwd")
                    if f.Length > 50 * 1024 * 1024
                        throw Error("techniek")
                    b := Buffer(f.Length), f.Pos := 0, f.RawRead(b), f.Close()
                } catch OSError
                    break
                this.Bestaand[naam] := stand
                return ',"naam":"' RegExReplace(naam, "[^\w. -]", "_") '","inhoud":"' (b.Size ? Beeld.Base64(b.Ptr, b.Size) : "") '"'
            }
            Sleep 100
        }
        return ""
    }
}
