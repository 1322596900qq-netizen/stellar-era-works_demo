using System;

/// <summary>树木适宜生境掩码，可组合。</summary>
[Flags]
public enum TreeBiomeMask
{
    None = 0,
    Mountain = 1,
    Plain = 2,
    Desert = 4,
    Riparian = 8,
}
