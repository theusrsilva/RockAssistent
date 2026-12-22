using System.Collections.Concurrent;
using PKHeX.Core;
using TradeRock.Core.Builder;
using TradeRock.Core.Dex;

namespace TradeRock.Core.Competitive;

/// <summary>
/// As tabelas de um jogo no PKHeX.Core vistas pela aba Competitivo: formas presentes, status base, habilidades, golpes e
/// itens. Os golpes juntam os jogos da mesma geração que trocam entre si (os tutores do HGSS valem no Platinum) e o que
/// se herda por ovo e pela pré-evolução; da Gen 4 à 7, os que só vêm de um jogo mais antigo ficam à parte. Golpes de
/// evento (Mystery Gift) não entram: no texto importado do Showdown a pessoa ainda consegue usá-los, com um aviso.
/// </summary>
internal sealed class GameTables
{
    private static readonly ConcurrentDictionary<string, Lazy<GameTables>> Cache = new();

    /// <summary>MOs: não passam para a geração seguinte.</summary>
    private static readonly HashSet<int> HiddenMachines = [15, 19, 57, 70, 127, 148, 249, 250, 291, 431, 432];

    private readonly EntityContext _context;
    private readonly IPersonalTable _personal;

    private GameTables(string key)
    {
        _context = PkhexAvailability.Games[key].Context;
        _personal = Personal(key);
        Items = HeldItems(key);
    }

    public static GameTables For(string key) => Cache.GetOrAdd(key, k => new(() => new GameTables(k))).Value;

    /// <summary>Ids do Showdown dos itens que se podem segurar no jogo.</summary>
    public IReadOnlyList<string> Items { get; }

    public bool Exists(int species) => species is > 0 and <= ushort.MaxValue && species <= _personal.MaxSpeciesID && _personal.IsSpeciesInGame((ushort)species);

    public bool CanEvolve(int species) => EvolutionTree.GetEvolutionTree(_context).Forward.GetForward((ushort)species, 0).ToArray()
        .Any(e => Exists(e.Species));

    public List<CompetitiveForm> Forms(int species)
    {
        var found = Found(species);
        var present = found.Select(f => f.Forme.Id).ToHashSet();
        return [.. found.Select(f => Build((ushort)species, f.Form, f.Forme, present))];
    }

    /// <summary>As formas que dá para montar direto, sem as que só existem na batalha. Barato: não lê os golpes.</summary>
    public IEnumerable<ShowdownData.Forme> Own(int species)
    {
        var found = Found(species);
        var present = found.Select(f => f.Forme.Id).ToHashSet();
        return found.Select(f => f.Forme).Where(f => CompetitiveService.From(f, present, species).Count == 0);
    }

    public int MaxSpecies => _personal.MaxSpeciesID;

    private List<(byte Form, ShowdownData.Forme Forme)> Found(int species)
    {
        if (!Exists(species) || ShowdownData.Instance.Default(species) is not { } first)
            return [];
        var id = (ushort)species;
        var found = new List<(byte Form, ShowdownData.Forme Forme)>();
        for (byte form = 0; form < Math.Max(1, (int)_personal.GetFormEntry(id, 0).FormCount); form++)
        {
            if (!_personal.IsPresentInGame(id, form) || FormInfo.IsTotemForm(id, form, _context) || FormInfo.IsLordForm(id, form, _context))
                continue;
            // Forma só cosmética (Unown, Vivillon...) não tem entrada no Showdown: joga igual à padrão.
            if (Resolve(id, form, first) is { } forme && found.All(f => f.Forme != forme))
                found.Add((form, forme));
        }
        return found;
    }

    private ShowdownData.Forme? Resolve(ushort species, byte form, ShowdownData.Forme first)
    {
        var data = ShowdownData.Instance;
        var name = ShowdownParsing.GetStringFromForm(form, BuilderData.Strings, species, _context);
        if (name.Length == 0)
            return form == 0 ? first : null;
        var slug = first.Id + ShowdownData.Slug(name.Replace("♀", "f").Replace("♂", "m"));
        return data.Form(slug) ?? (form == 0 ? first : null);
    }

    private CompetitiveForm Build(ushort species, byte form, ShowdownData.Forme forme, IReadOnlySet<string> present)
    {
        var pi = _personal.GetFormEntry(species, form);
        var generation = _context.Generation;
        string[] types = TypeByForm(species, forme.Id) is { } own ? [own] : [TypeName(pi.Type1), TypeName(pi.Type2)];
        var from = CompetitiveService.From(forme, present, species);
        var moves = new bool[1024];
        var older = new bool[1024];
        if (from.Count == 0)
        {
            Learn(moves, _context, species, form);
            if (_context is EntityContext.Gen4 or EntityContext.Gen5 or EntityContext.Gen6 or EntityContext.Gen7)
                for (var old = EntityContext.Gen3; old < _context; old++)
                    Learn(older, old, species, form);
            // O golpe que só a versão não tem (Z-A: o que o jogo não usa) o PKHeX já deixa fora das tabelas dele.
        }
        List<CompetitiveAbility> abilities = [];
        if (generation >= 3 && pi is IPersonalAbility ab)
            for (var i = 0; i < ab.AbilityCount; i++)
                if (ab.GetAbilityAtIndex(i) is var a and > 0 && abilities.All(x => x.Id != a))
                    abilities.Add(new CompetitiveAbility(a, i == 2));
        string[] genders = pi.Genderless ? [] : pi.OnlyMale ? ["male"] : pi.OnlyFemale ? ["female"] : ["male", "female"];
        return new CompetitiveForm(CompetitiveService.FormId(forme.Pokemon, species), forme.Id, forme.Name, [.. types.Distinct()],
            [pi.HP, pi.ATK, pi.DEF, pi.SPA, pi.SPD, pi.SPE], abilities, genders, Ids(moves), Ids(older, moves),
            forme.Items ?? [], forme.Mega, from, _context == EntityContext.Gen8 && Gigantamax.CanToggle(species, form));

        string TypeName(byte raw) => ((MoveType)raw).GetMoveTypeGeneration(generation).ToString().ToLowerInvariant();
        static List<int> Ids(bool[] set, bool[]? except = null) =>
            [.. Enumerable.Range(1, set.Length - 1).Where(i => set[i] && except?[i] != true && (except is null || !HiddenMachines.Contains(i)))];
    }

    /// <summary>
    /// O Arceus, o Silvally e o Castform mudam de tipo pela habilidade: nas tabelas do jogo (e do PKHeX) todas as formas
    /// ficam como Normal até a Gen 7. O tipo está no nome da forma.
    /// </summary>
    private static string? TypeByForm(ushort species, string forme) => (Species)species switch
    {
        Species.Arceus when forme.Length > 6 => forme[6..],
        Species.Silvally when forme.Length > 8 => forme[8..],
        Species.Castform => forme switch { "castformsunny" => "fire", "castformrainy" => "water", "castformsnowy" => "ice", _ => null },
        _ => null,
    };

    /// <summary>Tudo o que a forma aprende nos jogos da geração: nível, máquinas, tutores, ovo e as pré-evoluções dela.</summary>
    private static void Learn(bool[] result, EntityContext context, ushort species, byte form)
    {
        var table = Personal(context);
        if (species > table.MaxSpeciesID)
            return;
        if (!table.IsPresentInGame(species, form))
        {
            // Forma regional nasceu na geração dela; as outras (Rotom, Deoxys) jogam com os golpes da padrão.
            if (form != 0 && RegionalFrom(species, form, context))
                return;
            form = 0;
            if (!table.IsPresentInGame(species, 0))
                return;
        }
        var blank = EntityBlank.GetBlank(context);
        var chain = new List<(ushort Species, byte Form)> { (species, form) };
        chain.AddRange(EvolutionTree.GetEvolutionTree(context).Reverse.GetPreEvolutions(species, form));
        // O Deoxys muda de forma quando quer e fica com os golpes: vale o que qualquer uma aprende.
        if (species == (ushort)Species.Deoxys)
            chain.AddRange(Enumerable.Range(0, 4).Where(f => f != form && table.IsPresentInGame(species, (byte)f)).Select(f => (species, (byte)f)));
        foreach (var source in Sources(context))
        {
            // O PKHeX só preenche os tutores comuns no HGSS (que tem todos os do Platinum); nos outros dois, pedir por eles estoura.
            var types = source is LearnSource4DP or LearnSource4Pt ? MoveSourceType.All & ~MoveSourceType.SpecialTutor : MoveSourceType.All;
            foreach (var (s, f) in chain)
            {
                var evo = new EvoCriteria { Species = s, Form = f, LevelMax = 100, LevelMin = 1 };
                source.GetAllMoves(result, blank, evo, types);
                if (source is IEggSource eggs)
                    foreach (var move in eggs.GetEggMoves(s, f))
                        result[move] = true;
            }
        }
        // Na Gen 1, os golpes do nível 1 ficam nos dados da espécie, fora da lista de níveis.
        foreach (var key in context is EntityContext.Gen1 or EntityContext.Gen2 ? (string[])["rb", "y"] : [])
            foreach (var (s, f) in chain)
                if (s <= 151 && Personal(key).GetFormEntry(s, f) is PersonalInfo1 first)
                    result[first.Move1] = result[first.Move2] = result[first.Move3] = result[first.Move4] = true;
        // Volt Tackle: do Pichu chocado com a Light Ball, desde o Emerald; o PKHeX confere à parte.
        if (context is not (EntityContext.Gen1 or EntityContext.Gen2 or EntityContext.Gen7b or EntityContext.Gen8a or EntityContext.Gen9a)
            && chain.Any(c => c.Species == (ushort)Species.Pichu))
            result[(int)Move.VoltTackle] = true;
        result[0] = false;
    }

    private static bool RegionalFrom(ushort species, byte form, EntityContext context) =>
        context.Generation < 7 && FormConverter.GetFormList(species, BuilderData.Strings.types, BuilderData.Strings.forms, EntityContext.Gen7) is var names
        && form < names.Length && names[form].StartsWith("Alola", StringComparison.Ordinal);

    private static ILearnSource[] Sources(EntityContext context) => context switch
    {
        EntityContext.Gen1 => [LearnSource1RB.Instance, LearnSource1YW.Instance],
        EntityContext.Gen2 => [LearnSource2GS.Instance, LearnSource2C.Instance, LearnSource1RB.Instance, LearnSource1YW.Instance],
        EntityContext.Gen3 => [LearnSource3RS.Instance, LearnSource3E.Instance, LearnSource3FR.Instance, LearnSource3LG.Instance],
        EntityContext.Gen4 => [LearnSource4DP.Instance, LearnSource4Pt.Instance, LearnSource4HGSS.Instance],
        EntityContext.Gen5 => [LearnSource5BW.Instance, LearnSource5B2W2.Instance],
        EntityContext.Gen6 => [LearnSource6XY.Instance, LearnSource6AO.Instance],
        EntityContext.Gen7 => [LearnSource7SM.Instance, LearnSource7USUM.Instance],
        EntityContext.Gen7b => [LearnSource7GG.Instance],
        EntityContext.Gen8 => [LearnSource8SWSH.Instance],
        EntityContext.Gen8b => [LearnSource8BDSP.Instance],
        EntityContext.Gen8a => [LearnSource8LA.Instance],
        EntityContext.Gen9 => [LearnSource9SV.Instance],
        EntityContext.Gen9a => [LearnSource9ZA.Instance],
        _ => throw new ArgumentOutOfRangeException(nameof(context)),
    };

    /// <summary>A tabela mais completa da geração (para saber o que existe nela).</summary>
    private static IPersonalTable Personal(EntityContext context) => Personal(PkhexAvailability.Games.Last(g => g.Value.Context == context).Key);

    internal static IPersonalTable Personal(string key) => key switch
    {
        "rb" => PersonalTable.RB,
        "y" => PersonalTable.Y,
        "gs" => PersonalTable.GS,
        "c" => PersonalTable.C,
        "rs" => PersonalTable.RS,
        "e" => PersonalTable.E,
        "frlg" => PersonalTable.FR,
        "dp" => PersonalTable.DP,
        "pt" => PersonalTable.Pt,
        "hgss" => PersonalTable.HGSS,
        "bw" => PersonalTable.BW,
        "b2w2" => PersonalTable.B2W2,
        "xy" => PersonalTable.XY,
        "oras" => PersonalTable.AO,
        "sm" => PersonalTable.SM,
        "usum" => PersonalTable.USUM,
        "lgpe" => PersonalTable.GG,
        "swsh" => PersonalTable.SWSH,
        "bdsp" => PersonalTable.BDSP,
        "pla" => PersonalTable.LA,
        "sv" => PersonalTable.SV,
        "za" => PersonalTable.ZA,
        _ => throw new ArgumentOutOfRangeException(nameof(key)),
    };

    private IReadOnlyList<string> HeldItems(string key)
    {
        if (!CompetitiveService.Rules(key).Items)
            return [];
        var version = PkhexAvailability.Games[key].Versions[0];
        var names = BuilderData.Strings.GetItemStrings(_context, version);
        var held = BlankSaveFile.Get(version).HeldItems.ToArray();
        return [.. held.Where(i => i > 0 && i < names.Length).Select(i => ShowdownData.Slug(names[i])).Where(s => s.Length > 0).Distinct()];
    }
}
