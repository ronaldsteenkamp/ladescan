; =====================================================================
; Hulpje van Ladescan: klikt in Pharmacom Nieuw het menu-onderdeel Bestand > Print- en filemanager aan, via de Java
; Access Bridge. Draait los, omdat zo'n klik pas terugkomt als het geopende venster weer dicht is.
; Leest alleen de menubalk en het menu Bestand; nooit wat er in Pharmacom Nieuw op het scherm staat.
; Argumenten: <venster> <map met de koppeling>. Uitkomst: 0 geklikt, 2 geen koppeling, 3 onderdeel ontbreekt of staat uit.
; =====================================================================
#Requires AutoHotkey v2.0 64-bit
#SingleInstance Off
#NoTrayIcon

global Venster := Integer(A_Args[1]), Dll := A_Args[2] "\windowsaccessbridge-64.dll", Info := Buffer(8192, 0)
try
    uit := Klik()
catch
    uit := 2
ExitApp uit

Klik() {
    ; 8: ook de bestanden waar de koppeling zelf op steunt uit die map laden
    if !DllCall("LoadLibraryExW", "wstr", Dll, "ptr", 0, "uint", 8, "ptr")
        return 2
    DllCall(Dll "\Windows_run", "cdecl")
    loop 250 {
        Sleep 20
        if DllCall(Dll "\isJavaWindow", "ptr", Venster, "cdecl int")
            break
        if A_Index = 250
            return 2
    }
    if !DllCall(Dll "\getAccessibleContextFromHWND", "ptr", Venster, "int*", &vm := 0, "int64*", &begin := 0, "cdecl int")
        return 2
    doel := Zoek(vm, begin)
    if !doel
        return 3
    ; één handeling, met de naam "click"
    wat := Buffer(4 + 32 * 512, 0)
    NumPut("int", 1, wat), StrPut("click", wat.Ptr + 4, "UTF-16")
    return DllCall(Dll "\doAccessibleActions", "int", vm, "int64", doel, "ptr", wat, "int*", &fout := 0, "cdecl int") ? 0 : 3
}

Zoek(vm, ac, diep := 0) {
    if diep > 8 || !DllCall(Dll "\getAccessibleContextInfo", "int", vm, "int64", ac, "ptr", Info, "cdecl int")
        return 0
    ; naam (1024 tekens), omschrijving (1024), rol en rol in het Engels (256), standen en standen in het Engels (256)
    naam := StrGet(Info, "UTF-16"), rol := StrGet(Info.Ptr + 4608, "UTF-16"), stand := StrGet(Info.Ptr + 5632, "UTF-16")
    kinderen := NumGet(Info, 6148, "int")
    if rol = "menu item"
        return naam = "Print- en filemanager" && InStr(stand, "enabled") ? ac : 0
    if !(rol = "frame" || rol = "root pane" || rol = "layered pane" || rol = "menu bar" || (rol = "menu" && naam = "Bestand"))
        return 0
    loop Min(kinderen, 200) {
        kind := DllCall(Dll "\getAccessibleChildFromContext", "int", vm, "int64", ac, "int", A_Index - 1, "cdecl int64")
        if kind && (gevonden := Zoek(vm, kind, diep + 1))
            return gevonden
        if kind
            DllCall(Dll "\releaseJavaObject", "int", vm, "int64", kind, "cdecl")
    }
    return 0
}
