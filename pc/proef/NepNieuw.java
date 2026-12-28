import java.awt.*;
import java.awt.event.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.List;
import javax.swing.*;

/**
 * Nagemaakt Pharmacom Nieuw voor de proef op GitHub: alleen het menu en de Print- en filemanager, in Java, zodat de echte
 * koppeling (Java Access Bridge) en de echte toetsen worden getest. Verzonnen lijsten. Wordt nooit uitgebracht.
 * Gebruik: javaw NepNieuw.java <map> <goed|klein|slot>. Het overzicht staat in de lijst zodra het nagemaakte Classic gemaakt.txt schreef.
 */
public class NepNieuw {
    static final int CB = 13, CH = 30;
    static Path map;
    static JFrame frame;
    static String stand = "soort";
    static int boven, gekozen;
    static List<String[]> lijst;

    public static void main(String[] a) {
        map = Path.of(a[0]);
        boolean slot = a[1].equals("slot");
        SwingUtilities.invokeLater(() -> {
            frame = new JFrame("Pharmacom (nagemaakt)");
            JMenu bestand = new JMenu("Bestand");
            JMenuItem uit = new JMenuItem("Uitloggen"), pf = new JMenuItem("Print- en filemanager");
            pf.setEnabled(!slot);
            pf.addActionListener(e -> open());
            bestand.add(uit);
            bestand.add(pf);
            JMenuBar balk = new JMenuBar();
            balk.add(bestand);
            frame.setJMenuBar(balk);
            frame.setSize(700, 400);
            frame.setLocation(300, 200);
            frame.setDefaultCloseOperation(JFrame.EXIT_ON_CLOSE);
            frame.setVisible(true);
            if (a[1].equals("klein")) frame.setExtendedState(Frame.ICONIFIED);
        });
    }

    static String dag(LocalDate d) {
        return d.format(DateTimeFormatter.ofPattern("ddMMyyyy"));
    }

    static void open() {
        stand = "soort";
        boven = gekozen = 0;
        lijst = new ArrayList<>();
        LocalDate nu = LocalDate.now();
        for (int i = 0; i < 17; i++) lijst.add(new String[] {dag(nu), "LOG001", "Proeflijst " + i, "SP08"});
        if (Files.exists(map.resolve("gemaakt.txt"))) lijst.add(new String[] {dag(nu), "LOG020", "Inventarisatie-overzicht", "FILE"});
        for (int i = 0; i < 9; i++) lijst.add(new String[] {dag(nu.minusDays(1)), "LOG020", "Inventarisatie-overzicht", "FILE"});
        JDialog d = new JDialog(frame, "Print- en filemanager", true);
        JPanel vlak = new JPanel() {
            @Override
            protected void paintComponent(Graphics g) {
                teken((Graphics2D) g);
            }
        };
        vlak.setPreferredSize(new Dimension(80 * CB, 25 * CH));
        vlak.setFocusable(true);
        vlak.addKeyListener(new KeyAdapter() {
            @Override
            public void keyPressed(KeyEvent e) {
                toets(e.getKeyCode(), d);
                vlak.repaint();
            }
        });
        // zoals het echte venster: eigen titelbalk van 25 beeldpunten en een smalle rand, samen 1045 x 779
        vlak.setBorder(null);
        JPanel rand = new JPanel(new BorderLayout());
        rand.setBackground(new Color(120, 120, 120));
        rand.setBorder(BorderFactory.createEmptyBorder(0, 1, 4, 4));
        JPanel titel = new JPanel();
        titel.setBackground(new Color(0, 60, 160));
        titel.setPreferredSize(new Dimension(80 * CB, 25));
        rand.add(titel, BorderLayout.NORTH);
        rand.add(vlak, BorderLayout.CENTER);
        d.setUndecorated(true);
        d.setContentPane(rand);
        d.pack();
        d.setLocationRelativeTo(frame); // bij een geminimaliseerd venster is dat ver buiten het scherm, net als in het echt
        vlak.requestFocusInWindow();
        d.setVisible(true); // komt pas terug als het venster dicht is, net als in het echt
    }

    static void toets(int k, JDialog d) {
        if (stand.equals("soort") && k == KeyEvent.VK_ENTER) stand = "lijst";
        else if (stand.equals("soort") && k == KeyEvent.VK_F8) d.dispose();
        else if (stand.equals("vraag")) {
            if (k == KeyEvent.VK_J) download();
            stand = "lijst";
        } else if (stand.equals("lijst")) {
            if (k == KeyEvent.VK_F8) d.dispose();
            else if (k == KeyEvent.VK_D) stand = "vraag";
            else if (k == KeyEvent.VK_DOWN && gekozen < 15) gekozen++;
            else if (k == KeyEvent.VK_F1 && boven + 16 < lijst.size()) boven += 13;
        }
    }

    static void download() {
        try {
            LocalDateTime t = LocalDateTime.ofInstant(Files.getLastModifiedTime(map.resolve("gemaakt.txt")).toInstant(), ZoneId.systemDefault());
            long tijd = 100000000L - (t.getHour() * 1000000L + t.getMinute() * 10000L + t.getSecond() * 100L);
            String naam = String.format("LOG020%02d%03d%08d001", t.getYear() % 100, t.getDayOfYear(), tijd);
            boolean goed = lijst.get(boven + gekozen)[1].equals("LOG020") && lijst.get(boven + gekozen)[0].equals(dag(LocalDate.now()));
            Files.write(map.resolve(goed ? naam : "verkeerde-regel.txt"), "VERZONNEN RAPPORT\r\n \r\n\f".getBytes(StandardCharsets.US_ASCII));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    static void teken(Graphics2D g) {
        g.setColor(Color.BLACK);
        g.fillRect(0, 0, 80 * CB, 25 * CH);
        g.setFont(new Font("Courier New", Font.BOLD, 22));
        g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
        String datum = LocalDate.now().format(DateTimeFormatter.ofPattern("dd-MM-yyyy"));
        rij(g, 0, String.format("%-20s%-42s%s    P-XX", "Pharmacom CE", "Printmanager", datum));
        rij(g, 1, " ".repeat(30) + " File/Printmanager ");
        if (stand.equals("soort")) {
            String[] s = {"            Soort bestanden", "", "", " Printfiles", " Ext.Integratie", " Wijzig download dir.(C:\\PPCOMM)"};
            for (int i = 0; i < s.length; i++) rij(g, 6 + i, " ".repeat(42) + s[i]);
            return;
        }
        rij(g, 2, "    Datum    Lijst  Omschrijving                 Printer Status        Verwijder");
        for (int i = 0; i < 16 && boven + i < lijst.size(); i++) {
            String[] r = lijst.get(boven + i);
            if (i == gekozen) {
                g.setColor(new Color(0, 128, 128));
                g.fillRect(2 * CB, (4 + i) * CH, 78 * CB, CH);
            }
            String pijl = i == gekozen && stand.equals("lijst") ? ">" : " ";
            rij(g, 4 + i, String.format("%2d%s %s %s %-28s %-21s %s", i + 1, pijl, r[0], r[1], r[2], r[3], "27012027"));
        }
        g.setColor(new Color(0, 0, 128));
        g.fillRect(0, 21 * CH, 80 * CB, CH);
        rij(g, 21, "F1:Verder  ESC:Afbreken  F8:Einde");
        rij(g, 22, " ".repeat(67) + " Printfiles ");
        if (stand.equals("vraag")) rij(g, 23, " ".repeat(48) + "Downloaden van bestand (J/N)? ");
    }

    static void rij(Graphics2D g, int y, String s) {
        g.setColor(new Color(192, 192, 192));
        for (int k = 0; k < s.length(); k++) if (s.charAt(k) != ' ') g.drawString(s.substring(k, k + 1), k * CB, y * CH + 23);
    }
}
