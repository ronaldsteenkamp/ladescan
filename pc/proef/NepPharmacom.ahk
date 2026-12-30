; =====================================================================
; Nagemaakt Pharmacom voor de proef op GitHub. Tekent 80 x 24 tekens zoals AniTa en luistert naar gewone toetsen.
; Verzonnen artikelen. Hoort niet bij het programma en wordt nooit uitgebracht.
; NepPharmacom.exe <map> <goed|terug|venster|start|hoofd|doof|vast>: schrijft elke boeking in <map>\boekingen.txt
;   terug:   na het opslaan klopt de voorraad niet; dat blijkt bij de volgende boeking op hetzelfde artikel
;   venster: tijdens het boeken komt Pharmacom naar voren, alsof iemand het aanklikt
;   doof:    F10 doet niets
;   traag:   reageert pas na 250 ms en tekent dan eerst de bovenste helft
;   vast:    Stamgegevens opslaan met F8 lukt niet, maar dat is niet te zien
; Stamgegevens komt bij het opslaan in <map>\stam.txt
;   hoofd:   begint op het hoofdmenu; bij 8, B, 3 en J maakt het een overzicht (<map>\gemaakt.txt)
;   start:   begint op het inlogscherm (code Xx, let op hoofdletters) en is met F8 en J af te sluiten
; =====================================================================
#Requires AutoHotkey v2.0 64-bit
#SingleInstance Force
#NoTrayIcon

; groot: zo groot als schermvullend op een gewoon beeldscherm
global Groot := A_Args.Length > 2 && A_Args[3] = "groot"
global CB := Groot ? 20 : 11, CH := Groot ? 36 : 20, MapUit := A_Args[1], Storing := A_Args[2]
global Artikelen := Map(
    "T0001", { naam: "TESTAMOL TABLET 500MG", verp: 4, los: 0, min: 1, wijze: "H", hoev: 2, gefix: "N" },
    "T0002", { naam: "FICTIVA CAPSULE 2,5/2,5MCG/DO VERZONNEN PATR 60DO+", verp: 3, los: 5, min: 2, wijze: "A", hoev: 4, gefix: "N" },
    "T0003", { naam: "VEELOL DRANK 8/0 B8 O0 1Il", verp: 6, los: 0, min: 1234, wijze: "A", hoev: 4321, gefix: "J" },
    "T0004", { naam: "LEEGOL TABLET 10MG", verp: 0, los: 0, leeg: true })
global Soort := Storing = "start" ? "inlog" : Storing = "hoofd" ? "hoofd" : "zoeken", Invoer := "", Nr := "", Veld := 1, Omhoog := false, W := Leeg(), Velden := 0

; Stamgegevens: R of W, het veld met de cursor, wat er al is getypt, het rubrieknummer en de nieuwe waarden
; hoever het weigeren van een bestelling is, en het aantal
global Bestel := { stap: 0, aantal: "1" }
global Stam := { modus: "R", veld: "", getypt: "", rubriek: "", min: 0, wijze: "", hoev: 0, gefix: "", indik: "J" }
; T0004 heeft geen assortimentsgegevens: F10 opent dan een leeg formulier. Na U laat elke Enter dit zien: schermregel, kolom, tekst,
; ... (zelfde als NIEUW in src/pc/runner/nepstam.ts); daarna komt de vraag om akkoord
global NUL := "   0  (      0.00)"
global Nieuw := [[8, 24, "N"], [8, 38, "J"], [9, 24, "____"], [9, 24, NUL, 10, 24, "H"], [10, 38, "N"], [11, 24, "_____"], [11, 24, NUL, 12, 24, "J"],
    [12, 42, "J"], [13, 24, "000"], [13, 28, "__"], [14, 24, "000"], [14, 28, "__", 14, 45, "Lokatie"], [15, 24, "______"], [16, 24, "__"], [17, 24, "______"],
    [18, 24, "______"], [19, 24, "______"], [20, 24, "__"], [7, 68, "N"], [8, 68, "N"], [9, 68, "N"], [10, 68, "  1"], [10, 68, "  1/  1"], [11, 68, "_"],
    [12, 68, ".00"], [12, 68, "   ", 12, 77, "_"], [13, 68, ".00"], [13, 68, "   ", 16, 68, "TESTA"], [16, 68, "TESTA 50"], [16, 68, "        ", 18, 68, "N"], [20, 68, "____"]]

; voor de stand traag: alleen de bovenste helft staat er
global Half := false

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
; F10 is een systeemtoets
OnMessage 0x104, Toets
G.OnEvent("Close", (*) => ExitApp())
; Net als het echte als Windows het op de achtergrond houdt: niet vooraan, maar zelf denkt het van wel
G.Show((Groot ? "x0 y0 w" : "x20 y20 w") 80 * CB + 20 " h" 24 * CH + 20 (Storing = "start" || Storing = "hoofd" ? " NoActivate" : ""))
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
    if Soort = "funktie"
        r[23] := "Keuze : _ M:Muteren, R:RecentFunktie (R/W/V)  R      F8:Einde"
    if Soort = "stam"
        StamRegels(r)
    if Soort = "muteren" || Soort = "bestelling" {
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
        if Soort = "bestelling" {
            r[16] := Format("{:22}Bestel: {} {}", "", Nr, SubStr(a.naam, 1, 22))
            r[17] := "*** BESTELLING ***  Lst.aflev.: 04-12-2026 Ontv.: 08-12-2026 Tot.recept :"
            r[18] := "01.Groothandel: XXX                      02.Datum: 23-12-2026 03.Aantal: " (Bestel.stap < 3 ? "   1" : Bestel.aantal)
            r[19] := Format("{:-38}{:-27}{}  (       1)", "04.Besteltekst:", SubStr(a.naam, 1, 22), "30ST")
            r[20] := "05.Ind. CITO  :"
            r[21] := Format("Bestelling akkoord (J/N) {}   {:-30}{}", Bestel.stap = 0 || Bestel.stap = 5 ? "_" : "N",
                Bestel.stap > 3 ? "NIET bestellen!!" : "", Bestel.stap = 0 ? "" : "Rubriek " (Bestel.stap = 2 || Bestel.stap = 3 ? "3_" : "__"))
            r[23] := ""
        } else if Veld = 8
            r[23] := "Akkoord (J/N) _"
    }
    return r
}

NieuwRegels(r) {
    n := Stam.enters
    zet(y, x, t) => r[y + 1] := SubStr(Format("{:-80}", r[y + 1]), 1, x) t SubStr(Format("{:-80}", r[y + 1]), x + StrLen(t) + 1)
    r[7] := Format("{:33}ASSORTIMENT", "")
    for y, l in ["10 Assortiments-indik.:    Samenvoeg:", "11 Uitvulverpakking   :    Aanbreken:", "12 Minimum voorraad   :", "13 Bestel-wijze       :    Gefixeerd:",
        "14 Bestel-hoeveelheid :", "15 Bewaking voorraad  :    Eerst opmaken:", "16 Groothandels       :", "17 Lokatie-kodes      :"]
        r[y + 7] := l
    for y, l in ["24 Evenredig bestellen:", "25 Kritische vervaldat:", "26 Gedeeltelijk aflev.:", "27 Aantal labels/per  :", "28 Prijs op sticker   :"]
        zet(y + 6, 44, l)
    zet(18, 57, "34 Dispens:"), zet(7, 24, Stam.indik)
    if n = 0
        zet(7, 38, "_____")
    loop Max(Min(n, Nieuw.Length), 0) {
        s := Nieuw[i := A_Index]
        loop s.Length // 3
            zet(s[A_Index * 3 - 2], s[A_Index * 3 - 1], i < n ? StrReplace(s[A_Index * 3], "_", " ") : s[A_Index * 3])
    }
    r[23] := "Keuze : N N,W,R,V,P,[F7]:Info"
    if n > Nieuw.Length
        zet(22, 51, "Akkoord (J/N) _")
}

StamRegels(r) {
    s := Stam
    if s.modus = "N"
        return NieuwRegels(r)
    rij(nr, label, waarde, rechts := "") => Format("{:-44}{}", Format("{} {:-19}: {}", nr, label, waarde), rechts)
    getal(nr, n) => Format("{:-5} ({:10})", s.veld = nr ? SubStr(StamTekst(n) "____", 1, 4) : Format("{:4}", n), Format("{:.2f}", n * 30))
    r[7] := Format("{:33}ASSORTIMENT", "")
    r[8] := rij(10, "Assortiments-indik.", s.indik "  Samenvoeg: " (s.veld = "10b" ? "_____" : ""), "24 Evenredig bestellen: N")
    r[9] := rij(11, "Uitvulverpakking", "N  Aanbreken: J", "25 Kritische vervaldat:")
    r[10] := rij(12, "Minimum voorraad", getal("12", s.min), "26 Gedeeltelijk aflev.: J")
    r[11] := rij(13, "Bestel-wijze", s.wijze "  Gefixeerd: " s.gefix, "27 Aantal labels/per  : 1/  1")
    r[12] := rij(14, s.wijze = "A" ? "Aanvullen tot" : "Bestel-hoeveelheid", getal("14", s.hoev), "28 Prijs op sticker   : N")
    r[13] := rij(15, "Bewaking voorraad", "J  Eerst opmaken: N")
    r[14] := rij(16, "Groothandels", "GH1")
    r[15] := rij(17, "Lokatie-kodes", "LK")
    r[18] := rij(20, "Vaste besteltekst", "VERZONNEN TEKST")
    r[22] := Format("{:52}[L-mut.: 28-12-2026/XX]", "")
    r[23] := s.modus = "R" ? "Keuze : R N,W,R,V,P,[F7]:Info" : Format("{:-49}Rubriek   {}", "Keuze : W N,W,R,V,P,[F7]:Info", SubStr(s.rubriek "__", 1, 2))
    r[24] := s.modus = "R" ? Format("{:59}Toets 'RETURN'", "") : ""
}
; typen gaat teken voor teken over de oude waarde heen; de rest blijft staan
StamTekst(oud) => Stam.getypt SubStr(oud, StrLen(Stam.getypt) + 1)

StamToets(t) {
    global Soort
    s := Stam, a := Artikelen[Nr]
    if t = "ESC" || (s.modus = "R" && t = "ENTER")
        Soort := "artikel"
    else if s.modus = "R"
        return
    else if s.modus = "N" {
        if t == "U" && s.enters = -1
            s.indik := t, s.enters := 0
        else if t = "ENTER" && s.enters >= 0 && s.enters <= Nieuw.Length
            s.enters++
        else if t == "J" && s.enters > Nieuw.Length {
            Artikelen[Nr] := { naam: a.naam, verp: 0, los: 0, min: 0, wijze: "H", hoev: 0, gefix: "N", indik: "U" }
            FileAppend Nr " nieuw " s.indik "`n", MapUit "\stam.txt"
            Soort := "artikel"
        } else
            FileAppend Nr " toets " t " in het nieuwe formulier`n", MapUit "\stam.txt"
    }
    else if t = "F8" {
        if Storing != "vast"
            a.min := s.min, a.wijze := s.wijze, a.hoev := s.hoev, a.gefix := s.gefix, a.indik := s.indik
        FileAppend Nr " " s.min " " s.wijze " " s.hoev " " s.gefix (s.indik == "J" ? "" : " " s.indik) "`n", MapUit "\stam.txt"
        Soort := "artikel"
    } else if s.veld = "" {
        if IsDigit(t)
            s.rubriek .= t
        if StrLen(s.rubriek) = 2 {
            if s.rubriek = "10" || s.rubriek = "12" || s.rubriek = "13" || s.rubriek = "14"
                s.veld := s.rubriek, s.getypt := ""
            else
                FileAppend "Rubriek " s.rubriek " open`n", MapUit "\stam.txt"
        }
    } else if s.veld = "10" {
        if t == "J" || t == "N" || t == "U"
            s.indik := t, s.veld := "10b"
        else if t = "ENTER"
            s.veld := "10b"
    } else if s.veld = "10b" {
        s.veld := "", s.rubriek := ""
    } else if s.veld = "13" {
        if t == "A" || t == "H"
            s.wijze := t, s.veld := "13b"
        else if t = "ENTER"
            s.veld := "13b"
    } else if s.veld = "13b" {
        if t == "J" || t == "N"
            s.gefix := t
        s.veld := "", s.rubriek := ""
    } else {
        if IsDigit(t)
            s.getypt .= t
        if t = "ENTER" || StrLen(s.getypt) = (s.veld = "12" ? 4 : 5) {
            if s.getypt != "" && s.veld = "12"
                s.min := Integer(Trim(StamTekst(s.min)))
            else if s.getypt != ""
                s.hoev := Integer(Trim(StamTekst(s.hoev)))
            s.veld := "", s.rubriek := "", s.getypt := ""
        }
    }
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

Heel() {
    global Half := false
    DllCall("InvalidateRect", "ptr", G.Hwnd, "ptr", 0, "int", 0)
}

Toets(vk, lp, msg, hwnd) {
    shift := DllCall("GetKeyState", "int", 0x10, "short") < 0
    t := vk = 13 ? "ENTER" : vk = 27 ? "ESC" : vk = 121 ? "F10" : vk = 119 ? "F8" : vk = 113 && shift ? "F12" : (vk >= 48 && vk <= 57) || (vk >= 65 && vk <= 90) ? Chr(vk) : ""
    if t = ""
        return
    ; net als het echte: zonder Shift is het een kleine letter
    if StrLen(t) = 1 && shift = (DllCall("GetKeyState", "int", 0x14, "short") & 1)
        t := StrLower(t)
    if Storing != "traag"
        return Verwerk(t)
    ; elke toets zijn eigen wekker
    SetTimer(Verwerk.Bind(t), -250)
    return 0
}

Verwerk(t) {
    global Soort, Invoer, Nr, Veld, Omhoog, W, Velden, Stam, Half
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
        else if t = "F10" && Artikelen[Nr].HasProp("leeg")
            Soort := "stam", Stam := { modus: "N", enters: -1, indik: "J", veld: "" }
        else if t = "F10" && Storing != "doof"
            Soort := "funktie"
        else if t = "W"
            FileAppend "W op het artikelscherm`n", MapUit "\stam.txt"
    } else if Soort = "funktie" {
        if t = "ENTER" || t == "W" {
            a := Artikelen[Nr]
            Stam := { modus: t == "W" ? "W" : "R", veld: "", getypt: "", rubriek: "", min: a.min, wijze: a.wijze, hoev: a.hoev, gefix: a.gefix, indik: a.HasProp("indik") ? a.indik : "J" }
            Soort := "stam"
        } else if t = "ESC" || t = "F8"
            Soort := "artikel"
    } else if Soort = "bestelling" {
        ; N, 3, Enter, 0, Enter, Enter, J: zo weiger je in het echte een bestelling
        if t == "J" && (Bestel.stap = 0 || Bestel.stap = 5) {
            if Bestel.stap = 0 || Bestel.aantal != "0"
                FileAppend "BESTELD`n", MapUit "\boekingen.txt"
            Soort := "artikel"
        } else if Bestel.stap = 3 && t ~= "^\d$"
            Bestel.aantal := t
        else if t = ["N", "3", "ENTER", "ENTER", "ENTER", "-"][Bestel.stap + 1]
            Bestel.stap++
        else
            FileAppend "Bestelvraag: " t " bij stap " Bestel.stap "`n", MapUit "\boekingen.txt"
    } else if Soort = "stam" {
        StamToets(t)
    } else if t = "ESC"
        Soort := "artikel"
    else
        Boek(t)
    if Storing = "traag"
        Half := true, SetTimer(Heel, -60)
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
    ; T0002 komt onder zijn minimum: dan stelt het echte een bestelling voor. Niet bij "terug": dan zou de
    ; controle na de bestelvraag de fout al vinden, en die tussen HI en VV niet meer aan de beurt komen
    bestelt := Nr = "T0002" && Storing != "terug"
    FileAppend Nr " " W[1] " " verp "+" los "`n", MapUit "\boekingen.txt"
    Bestel.stap := 0, Bestel.aantal := "1"
    Soort := bestelt ? "bestelling" : "artikel"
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
    ; Stamgegevens heeft een rode titelbalk, een blauwe onderregel, witte waarden en een gekleurd veld onder de cursor; kleuren
    ; gemeten in het echte op 28-12-2026
    if Soort = "stam" {
        Vlek(dc, 6, 32, 13, 0x000080), Vlek(dc, 22, 0, 80, 0x800000)
        if Stam.modus = "W" && Stam.veld = ""
            Vlek(dc, 22, 59, 1, 0x8080FF), Vlek(dc, 22, 60, 1, 0x808000)
        else if Stam.veld = "12" || Stam.veld = "14"
            Vlek(dc, Stam.veld = "12" ? 9 : 11, 24, 4, 0x808000)
    }
    ; de bestelvraag heeft een blauwe balk en een blauwe besteltekst, en witte lijnen (gezien op 29-12-2026)
    if Soort = "bestelling" {
        Vlek(dc, 16, 0, 80, 0x800000), Vlek(dc, 18, 38, 31, 0x800000)
        for x in [[15, 0, 21], [15, 58, 22], [22, 0, 80]]
            Lijn(dc, x*)
    }
    for y, regel in Regels()
        loop parse Half && y > 12 ? "" : regel
            if A_LoopField != " " && (DllCall("SetTextColor", "ptr", dc, "uint", Wit(y - 1, A_Index - 1) ? 0xFFFFFF : 0xC0C0C0) || true)
                DllCall("TextOutW", "ptr", dc, "int", 10 + (A_Index - 1) * CB, "int", 10 + (y - 1) * CH, "wstr", A_LoopField, "int", 1)
    DllCall("SelectObject", "ptr", dc, "ptr", oud)
    DllCall("DeleteObject", "ptr", f), DllCall("DeleteObject", "ptr", zwart)
    DllCall("EndPaint", "ptr", hwnd, "ptr", ps)
    return 0
}
Wit(y, x) => Soort = "bestelling" && (y = 16 || (y = 18 && x > 37 && x < 69)) || Soort = "stam" && (y = 6 || y = 22 || (y > 6 && y < 21 && x > 23 && x < 44))
Lijn(dc, y, x, n) {
    b := DllCall("CreateSolidBrush", "uint", 0xFFFFFF, "ptr"), rc := Buffer(16)
    NumPut("int", 10 + x * CB, "int", 10 + y * CH + CH // 2, "int", 10 + (x + n) * CB, "int", 11 + y * CH + CH // 2, rc)
    DllCall("FillRect", "ptr", dc, "ptr", rc, "ptr", b), DllCall("DeleteObject", "ptr", b)
}
Vlek(dc, y, x, n, kleur) {
    b := DllCall("CreateSolidBrush", "uint", kleur, "ptr"), rc := Buffer(16)
    NumPut("int", 10 + x * CB, "int", 10 + y * CH, "int", 10 + (x + n) * CB, "int", 10 + (y + 1) * CH, rc)
    DllCall("FillRect", "ptr", dc, "ptr", rc, "ptr", b), DllCall("DeleteObject", "ptr", b)
}
