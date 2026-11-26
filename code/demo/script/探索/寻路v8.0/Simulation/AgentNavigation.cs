using System.Collections.Generic;
using PathfindingV8.Core;

namespace PathfindingV8.Simulation
{
    public sealed class NavAgent
    {
        public int Id;
        public int Node;
        public int PathIndex;
        public int[] Path;
        public uint[] PathVersions;
        public Building[] Triangle = new Building[3]; // home, work, shop
        public int LegIdx;
        public bool Waiting;
        public float BlockedCooldown;
        public float Speed = 8f; // chunks per second (macro)
        public float MoveAcc;
    }

    public sealed class AgentNavigation
    {
        public readonly List<NavAgent> Agents = new List<NavAgent>();
        readonly PathRequestPipeline _pipe;
        readonly INavigationSpace _space;
        const int LookAhead = 6;

        public AgentNavigation(PathRequestPipeline pipe)
        {
            _pipe = pipe;
            _space = pipe.Space;
        }

        public void Spawn(int count, TownGenerator7Zones town, DeterministicRng rng)
        {
            Agents.Clear();
            var homes = town.Zones["residential"];
            var works = new List<Building>();
            works.AddRange(town.Zones["industrial"]);
            works.AddRange(town.Zones["forest"]);
            works.AddRange(town.Zones["agriculture"]);
            works.AddRange(town.Zones["hightech"]);
            var shops = new List<Building>();
            shops.AddRange(town.Zones["commercial"]);
            shops.AddRange(town.Zones["core"]);
            if (homes.Count == 0 || works.Count == 0 || shops.Count == 0) return;

            for (int i = 0; i < count; i++)
            {
                var home = homes[i % homes.Count];
                var work = works[rng.RangeInt(0, works.Count)];
                var shop = shops[rng.RangeInt(0, shops.Count)];
                var ag = new NavAgent
                {
                    Id = i,
                    Node = home.Id,
                    Triangle = new[] { home, work, shop },
                    LegIdx = 1
                };
                Agents.Add(ag);
                RequestNext(ag);
            }
        }

        public void RequestNext(NavAgent ag)
        {
            if (ag.BlockedCooldown > 0) return;
            int goal = ag.Triangle[ag.LegIdx].Id;
            int start = ag.Node;
            if (!_pipe.IsReachable(start, goal))
            {
                bool found = false;
                for (int o = 1; o <= 2; o++)
                {
                    int alt = (ag.LegIdx + o) % 3;
                    int g = ag.Triangle[alt].Id;
                    if (_pipe.IsReachable(start, g))
                    {
                        ag.LegIdx = alt;
                        goal = g;
                        found = true;
                        break;
                    }
                }
                if (!found)
                {
                    ag.BlockedCooldown = 1.5f;
                    ag.Waiting = false;
                    return;
                }
            }

            // CRITICAL FIX: Set Waiting = true before enqueuing (OnComplete clears it synchronously on LRU hit).
            ag.Waiting = true;
            bool accepted = _pipe.TryRequest(new PathRequest
            {
                Agent = ag,
                StartNode = start,
                GoalNode = goal,
                Cacheable = true,
                OnComplete = (a, path) => Assign((NavAgent)a, path),
                OnFail = a => { var x = (NavAgent)a; x.Waiting = false; x.BlockedCooldown = 1.5f; }
            });
            if (!accepted)
            {
                ag.Waiting = false;
                ag.BlockedCooldown = 1.5f;
            }
        }

        public void RequestDetour(NavAgent ag, int goal)
        {
            // CRITICAL FIX: Clear stale path & mark Waiting = true so agent never spams duplicate requests every frame!
            ag.Path = null;
            ag.PathVersions = null;
            ag.Waiting = true;
            bool accepted = _pipe.TryRequest(new PathRequest
            {
                Agent = ag,
                StartNode = ag.Node,
                GoalNode = goal,
                Cacheable = false,
                OnComplete = (a, path) => Assign((NavAgent)a, path),
                OnFail = a => { var x = (NavAgent)a; x.Waiting = false; x.BlockedCooldown = 1.5f; }
            });
            if (!accepted)
            {
                ag.Waiting = false;
                ag.BlockedCooldown = 1.5f;
            }
        }

        void Assign(NavAgent ag, CachedPath entry)
        {
            ag.Path = entry.Path;
            ag.PathVersions = entry.Versions;
            ag.PathIndex = 0;
            ag.Waiting = false;
            ag.MoveAcc = 0;
        }

        public void Update(float dt)
        {
            for (int i = 0; i < Agents.Count; i++)
            {
                var ag = Agents[i];
                if (ag.BlockedCooldown > 0)
                {
                    ag.BlockedCooldown -= dt;
                    if (ag.BlockedCooldown <= 0) RequestNext(ag);
                    continue;
                }
                if (ag.Waiting || ag.Path == null || ag.Path.Length == 0) continue;

                // Forward-only look-ahead version / red check
                bool broken = false;
                int end = System.Math.Min(ag.PathIndex + LookAhead, ag.Path.Length - 1);
                for (int p = ag.PathIndex; p <= end; p++)
                {
                    int n = ag.Path[p];
                    if (!_space.IsPassable(n)) { broken = true; break; }
                    if (ag.PathVersions != null && p < ag.PathVersions.Length &&
                        (uint)_space.GetVersion(n) != ag.PathVersions[p])
                    { broken = true; break; }
                }
                if (broken)
                {
                    int goal = ag.Triangle[ag.LegIdx].Id;
                    RequestDetour(ag, goal);
                    continue;
                }

                ag.MoveAcc += ag.Speed * dt;
                while (ag.MoveAcc >= 1f && ag.Path != null && ag.PathIndex < ag.Path.Length - 1)
                {
                    ag.MoveAcc -= 1f;
                    ag.PathIndex++;
                    ag.Node = ag.Path[ag.PathIndex];
                    if (_space.GetTerrain(ag.Node) == TerrainType.Road)
                        _space.SetTraffic(ag.Node, _space.GetTraffic(ag.Node) + 0.15f);
                }

                if (ag.PathIndex >= ag.Path.Length - 1)
                {
                    ag.Path = null;
                    ag.LegIdx = (ag.LegIdx + 1) % 3;
                    RequestNext(ag);
                }
            }

            if (_space is FlatChunkGridSpace flat)
            {
                for (int i = 0; i < flat.Traffic.Length; i++)
                    if (flat.Traffic[i] > 0) flat.Traffic[i] *= 0.992f;
            }
        }

        public int CountOnRoad()
        {
            int c = 0;
            foreach (var a in Agents)
                if (_space.GetTerrain(a.Node) == TerrainType.Road) c++;
            return c;
        }

        public int CountCooldown()
        {
            int c = 0;
            foreach (var a in Agents) if (a.BlockedCooldown > 0) c++;
            return c;
        }

        public NavAgent PickActiveMover()
        {
            foreach (var a in Agents)
                if (a.Path != null && a.Path.Length > 2 && a.BlockedCooldown <= 0 && !a.Waiting)
                    return a;
            return Agents.Count > 0 ? Agents[0] : null;
        }
    }
}
