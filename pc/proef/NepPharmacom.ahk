; =====================================================================
; Nagemaakt Pharmacom voor de proef op GitHub. Tekent 80 x 24 tekens zoals AniTa en luistert naar gewone toetsen.
; Verzonnen artikelen. Hoort niet bij het programma en wordt nooit uitgebracht.
; NepPharmacom.exe <map> <goed|terug|venster|start|hoofd>: schrijft elke boeking in <map>\boekingen.txt
;   terug:   na het opslaan klopt de voorraad niet; dat blijkt bij de volgende boeking op hetzelfde artikel
;   venster: tijdens het boeken komt Pharmacom naar voren, alsof iemand het aanklikt
;   hoofd:   begint op het hoofdmenu; bij 8, B, 3 en J maakt het een overzicht (<map>\gemaakt.txt)
;   start:   begint op het inlogscherm (code Xx, let op hoofdletters) en is met F8 en J af te sluiten
; =====================================================================
#Requires AutoHotkey v2.0 64-bit
#SingleInstance Force
#NoTrayIcon

global CB := 11, CH := 20, MapUit := A_Args[1], Storing := A_Args[2]
global Artikelen := Map(
    "T0001", { naam: "TESTAMOL TABLET 500MG", verp: 4, los: 0 },
    "T0002", { naam: "FICTIVA CAPSULE 2,5/2,5MCG/DO VERZONNEN PATR 60DO+", verp: 3, los: 5 },
    "T0003", { naam: "VEELOL DRANK 8/0 B8 O0 1Il", verp: 6, los: 0 })
global Soort := Storing = "start" ? "inlog" : Storing = "hoofd" ? "hoofd" : "zoeken", Invoer := "", Nr := "", Veld := 1, Omhoog := false, W := Leeg(), Velden := 0

Leeg() => ["", "", "", "", "", "", "", "", "", "", ""]

; per scherm: welke toets naar welk scherm gaat; moet er zijn voordat het venster zich tekent
global Menukaart := Map(
    "inlog", Map("F8", "vraag"),
    "hoofd", Map("8", "logistiek", "F8", "inlog"),
    "logistiek", Map("3", "bevestig", "B", "management", "F8", "hoofd"),
    "management", Map("3", "bevestig2", "F8", "logistiek"),
    "bevestig2", Map("ENTER", "overzicht"),
    "overzicht", Map("ENTER", "overzicht", "J", "management"),
    "bevestig", Map("ENTER", "memo"),
    "memo", Map("ENTER", "intern"),
    "intern", Map("F12", "zoeken"),
    "vraag", Map("J", "dicht"))

global G := Gui("-Resize", "Nagemaakt Pharmacom")
G.BackColor := "808080"
OnMessage 0x0F, Teken
OnMessage 0x100, Toets
G.OnEvent("Close", (*) => ExitApp())
; Net als het echte als Windows het op de achtergrond houdt: niet vooraan, maar zelf denkt het van wel
G.Show("x20 y20 w" 80 * CB + 20 " h" 24 * CH + 20 (Storing = "start" || Storing = "hoofd" ? " NoActivate" : ""))
if Storing = "start" || Storing = "hoofd"
    DllCall("SetActiveWindow", "ptr", G.Hwnd)

Regels() {
    r := []
    loop 24
        r.Push("")
    if Menukaart.Has(Soort)
        return MenuRegels(r)
    r[1] := Format("{:-20}{:-42}{}", "Pharmacom CE", "Voorraad per geneesmiddel", "23-12-2026    P XX")
    if Soort = "zoeken" {
        r[5] := "  Intern nummer   :*    " Invoer
        return r
    }
    a := Artikelen[Nr]
    r[3] := Format("Intern nr.  {} {:-50}{:9}", Nr, a.naam, "30ST")
    r[23] := "Keuze :   M:Muteren, R:Recente historie, W:Website,  F8:Einde"
    if Soort = "muteren" {
        naam := W[1] == "HI" ? "Herinventarisatie" : W[1] == "VV" ? "Vervaldatum overschreden" : ""
        r[4] := Format("{:49}Voorraad:    {} (    {}.00)", "", a.verp, a.verp * 30 + a.los)
        r[5] := Format("Mutatie-reden                : {:-35}{}", W[1] " " naam, Veld > 1 ? "Rapp.code:___" : "")
        r[6] := Format("Mutatie aantal hele verpakk. : {:-16}{}", Invulveld(3, 4), Veld > 2 ? "30ST" : "")
        r[7] := Format("Mutatie-hoeveelheid aangebr. : {:-18}{} Bij/Af/Her  {}", Invulveld(4, 12), Veld > 3 ? "ST" : "  ", W[5])
        if W[5] = "A" {
            r[8] := "Afboeken per charge (J/N)    : " W[6]
            r[9] := "Ontvangstdatum/tijd          :"
            r[10] := "Groothandel (Bij retouren)   : " W[7]
        }
        if W[5] = "H" && Omhoog {
            r[8] := "Charge-nummer                : " W[9]
            r[9] := "Verval-datum                 : " (Veld = 10 ? SubStr(W[10] "________", 1, 8) : W[10])
            r[10] := "Groothandel                  : " W[11]
        }
        if Veld = 8
            r[23] := "Akkoord (J/N) _"
    }
    return r
}

; tijdens het typen links met streepjes erachter, na Enter rechts; een 0 wordt leeg
Invulveld(n, breed) {
    if Veld < n
        return ""
    if Veld = n
        return SubStr(W[n] "____________", 1, breed)
    return Format("{:" breed "}", W[n] = "0" ? "" : W[n])
}

MenuRegels(r) {
    kop(titel, rechts) => r[1] := Format("{:-20}{:-42}23-12-2026{}", "Pharmacom CE", titel, rechts)
    switch Soort {
        case "memo", "intern":
            kop("Voorraad per geneesmiddel", "    P XX")
            r[5] := Soort = "memo" ? "  Memocode/sterkte:     _____" : "  Intern nummer   :     _____"
        case "logistiek", "bevestig":
            kop("Logistiek en voorraadbeheer", Soort = "bevestig" ? " XX P-XX" : "    P-XX")
            r[6] := "             3" (Soort = "bevestig" ? ">" : " ") " R/M voorraad per geneesmiddel"
            r[14] := "             B  Management informatie                           >>"
        case "management", "bevestig2":
            kop("Management informatie", Soort = "bevestig2" ? " XX P-XX" : "    P-XX")
            r[6] := "             3" (Soort = "bevestig2" ? ">" : " ") " Inventarisatie overzicht"
        case "overzicht":
            jn(k, w := "N") => Velden >= k ? w : ""
            kop("Inventarisatie overzicht", "    P-XX")
            r[3] := "Memokode van " (Velden ? "Begin" : "_____") " t/m  " (Velden > 1 ? "Einde" : Velden ? "_____" : "")
            r[10] := "Alleen eigen geneesmiddelen (J/N)     " jn(2)
            r[12] := "Welke groep      (Return = Alle)      " (Velden = 3 ? "__" : "")
            r[13] := "Lokaties (Max. 6, Return = Alle)      " (Velden = 4 ? "___" : "")
            r[14] := "Alleen test op eerste lokatiekode"
            r[15] := "Dubbele regelafstand            (J/N) " jn(5)
            r[16] := "Afdrukken voorraad-waarde       (J/N) " jn(6) (Velden = 6 ? "     J=Artikelen afdrukken met vermel-" : "")
            r[17] := "Welke groothandel (Return = Alle)"
            r[18] := "Alleen aangebroken verpakkingen (J/N) " jn(8)
            r[19] := "Alleen voorraad afdrukken       (J/N) " jn(9)
            r[20] := "Verkort overzicht               (J/N) " jn(10, "J")
            if Velden = 11
                r[24] := Format("{:65}Akkoord J/N: _", "")
        case "hoofd":
            kop("H O O F D M E N U", "    P-XX")
            r[4] := "             1> Balieverwerking"
            r[11] := "             8  Logistiek en voorraadbeheer                     >>"
        default:
            kop("H O O F D M E N U", Format(" {:-2} _-", Invoer))
            if Soort = "vraag"
                r[3] := Format("{:42}Afsluiten Pharmacom (J/N)", "")
    }
    return r
}

Toets(vk, lp, msg, hwnd) {
    global Soort, Invoer, Nr, Veld, Omhoog, W, Velden
    shift := DllCall("GetKeyState", "int", 0x10, "short") < 0
    t := vk = 13 ? "ENTER" : vk = 27 ? "ESC" : vk = 119 ? "F8" : vk = 113 && shift ? "F12" : (vk >= 48 && vk <= 57) || (vk >= 65 && vk <= 90) ? Chr(vk) : ""
    if t = ""
        return
    ; net als het echte: zonder Shift is het een kleine letter
    if StrLen(t) = 1 && shift = (DllCall("GetKeyState", "int", 0x14, "short") & 1)
        t := StrLower(t)
    if Menukaart.Has(Soort) {
        if Soort = "overzicht" && (t = "J") != (Velden = 11)
            FileAppend "Toets " t " op de verkeerde plek`n", MapUit "\boekingen.txt"
        else if Menukaart[Soort].Has(StrUpper(t)) {
            if Soort = "overzicht" && t = "J"
                FileAppend "x", MapUit "\gemaakt.txt"
            Velden := Soort = "overzicht" ? Velden + 1 : 0
            Soort := Menukaart[Soort][StrUpper(t)]
        }
        else if Soort = "inlog" && StrLen(t) = 1 {
            Invoer .= t
            if StrLen(Invoer) = 2
                Soort := Invoer == "Xx" ? "hoofd" : "inlog", Invoer := ""
        }
        if Soort = "dicht"
            ExitApp
    } else if Soort = "zoeken" && t = "F8" {
        if Storing = "start"
            Soort := "logistiek"
    } else if Soort = "zoeken" {
        if StrLen(t) = 1
            Invoer .= t
        if StrLen(Invoer) = 5 {
            if Artikelen.Has(Invoer)
                Nr := Invoer, Soort := "artikel"
            Invoer := ""
        }
    } else if Soort = "artikel" {
        if t = "ESC"
            Soort := "zoeken"
        else if t = "M"
            Soort := "muteren", Veld := 1, Omhoog := false, W := Leeg()
    } else if t = "ESC"
        Soort := "artikel"
    else
        Boek(t)
    DllCall("InvalidateRect", "ptr", G.Hwnd, "ptr", 0, "int", 0)
    return 0
}

Boek(t) {
    global Soort, Veld, Omhoog, W
    if Veld = 8 {
        if t = "J"
            Bewaar()
        return
    }
    if t = "J"
        FileAppend "J op de verkeerde plek`n", MapUit "\boekingen.txt"
    if t != "ENTER"
        W[Veld] := (Veld = 6 ? "" : W[Veld]) t
    if t = "ENTER" || (Veld = 1 && StrLen(W[1]) = 2) || Veld = 5
        Veld++
    if Veld = 5 && W[1] == "HI" {
        a := Artikelen[Nr]
        Omhoog := Integer(W[3]) * 30 + Integer(W[4]) > a.verp * 30 + a.los
        W[5] := "H", Veld := Omhoog ? 9 : 8
    }
    ; 9, 10 en 11: charge-nummer, verval-datum en groothandel, alleen als de voorraad omhoog gaat
    if Veld = 12
        Veld := 8
    if Veld = 6 && t = "A"
        W[6] := "N" ; dat zet het echte zelf klaar
    if Veld = 4 && Storing = "venster" && W[3] != ""
        WinActivate G.Hwnd
}

Bewaar() {
    global Soort
    a := Artikelen[Nr], verp := Integer(W[3]), los := Integer(W[4])
    if W[1] = "HI"
        a.verp := verp, a.los := los
    else
        rest := a.verp * 30 + a.los - verp * 30 - los, a.verp := rest // 30, a.los := Mod(rest, 30)
    if Storing = "terug"
        a.los += 1
    FileAppend Nr " " W[1] " " verp "+" los "`n", MapUit "\boekingen.txt"
    Soort := "artikel"
}

Teken(wp, lp, msg, hwnd) {
    if hwnd != G.Hwnd
        return
    ps := Buffer(72, 0)
    dc := DllCall("BeginPaint", "ptr", hwnd, "ptr", ps, "ptr")
    f := DllCall("CreateFontW", "int", CH, "int", CB, "int", 0, "int", 0, "int", 400, "uint", 0, "uint", 0, "uint", 0,
        "uint", 0, "uint", 0, "uint", 0, "uint", 0, "uint", 0, "wstr", "Courier New", "ptr")
    oud := DllCall("SelectObject", "ptr", dc, "ptr", f, "ptr")
    zwart := DllCall("CreateSolidBrush", "uint", 0, "ptr"), rc := Buffer(16)
    NumPut("int", 10, "int", 10, "int", 10 + 80 * CB, "int", 10 + 24 * CH, rc)
    DllCall("FillRect", "ptr", dc, "ptr", rc, "ptr", zwart)
    DllCall("SetBkMode", "ptr", dc, "int", 1)
    DllCall("SetTextColor", "ptr", dc, "uint", 0xC0C0C0)
    for y, regel in Regels()
        loop parse regel
            if A_LoopField != " "
                DllCall("TextOutW", "ptr", dc, "int", 10 + (A_Index - 1) * CB, "int", 10 + (y - 1) * CH, "wstr", A_LoopField, "int", 1)
    DllCall("SelectObject", "ptr", dc, "ptr", oud)
    DllCall("DeleteObject", "ptr", f), DllCall("DeleteObject", "ptr", zwart)
    DllCall("EndPaint", "ptr", hwnd, "ptr", ps)
    return 0
}
