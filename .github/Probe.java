public class Probe {
    public static void main(String[] args) throws Exception {
        System.exit(new ProcessBuilder("/data/probe").inheritIO().start().waitFor());
    }
}
