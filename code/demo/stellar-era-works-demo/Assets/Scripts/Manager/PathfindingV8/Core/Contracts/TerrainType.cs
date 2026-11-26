namespace PathfindingV8.Core
{
    public enum TerrainType : byte
    {
        Green = 0,
        Yellow = 1,
        Red = 2,
        Road = 3
    }

    public static class NavProfiles
    {
        public const int MedievalPedestrian = 0;
        public const int ModernVehicle = 1;
        public const int InterstellarFlight = 2;
    }
}
