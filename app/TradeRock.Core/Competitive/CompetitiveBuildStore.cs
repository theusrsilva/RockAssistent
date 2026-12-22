using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using TradeRock.Core.Storage;

namespace TradeRock.Core.Competitive;

/// <summary>
/// As escolhas de uma montagem, em ids que valem em qualquer formato e em qualquer lugar (golpes, habilidade e forma
/// nacionais; item e natureza pelo nome do Showdown). Golpe 0 = vaga vazia.
/// </summary>
/// <param name="Points">EVs, Stat Exp, AVs, níveis de esforço ou pontos do Champions: HP, Atk, Def, SpA, SpD, Spe.</param>
/// <param name="Ivs">IVs ou DVs, na mesma ordem.</param>
public sealed record BuildSpec(string? Nickname, int Level, bool Shiny, string? Gender, string? Item, int? Ability,
    IReadOnlyList<int> Moves, IReadOnlyList<int> Points, IReadOnlyList<int> Ivs, string? Nature, string? Tera,
    int? DynamaxLevel, bool Gigantamax);

/// <param name="FormId">0 = a forma padrão; senão, o pokemon do PokeAPI.</param>
public sealed record BuildInput(string? Name, string? Format, int FormId, BuildSpec? Build);

public sealed record BuildView(Guid Id, int SpeciesId, int FormId, string Format, string Name, BuildSpec Build,
    DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt);

public sealed class BuildException(string code) : Exception(code)
{
    public string Code { get; } = code;
}

/// <summary>
/// As montagens da aba Competitivo, por conta como o cofre. É só simulação: não cria Pokémon. Guarda qualquer
/// combinação (a tela avisa das incomuns) e só recusa o que está fora do formato dos dados. Apagar é lógico
/// (<see cref="CompetitiveBuild.DeletedAt"/>), para a sincronização poder levar a exclusão adiante.
/// </summary>
public sealed class CompetitiveBuildStore(IDbContextFactory<TradeRockDb> dbFactory, TimeProvider time)
{
    public const int MaxPerSpecies = 50;
    public const int MaxName = 40;
    public const int MaxPerAccount = 5000;

    public async Task<IReadOnlyList<BuildView>> ListAsync(int species, CancellationToken ct)
    {
        await using var db = await dbFactory.CreateDbContextAsync(ct);
        var rows = await db.CompetitiveBuilds.AsNoTracking().Where(b => b.SpeciesId == species && b.DeletedAt == null)
            .OrderBy(b => b.CreatedAt).ThenBy(b => b.Id).ToListAsync(ct);
        return [.. rows.Select(View)];
    }

    /// <summary>As de todas as espécies num formato: os adversários salvos da calculadora de dano.</summary>
    public async Task<IReadOnlyList<BuildView>> ListByFormatAsync(string format, CancellationToken ct)
    {
        await using var db = await dbFactory.CreateDbContextAsync(ct);
        var rows = await db.CompetitiveBuilds.AsNoTracking().Where(b => b.Format == format && b.DeletedAt == null)
            .OrderBy(b => b.SpeciesId).ThenBy(b => b.CreatedAt).ThenBy(b => b.Id).ToListAsync(ct);
        return [.. rows.Select(View)];
    }

    public async Task<BuildView> CreateAsync(int species, BuildInput input, CancellationToken ct)
    {
        if (species is < 1 or > 5000)
            throw new BuildException("species_not_found");
        var (name, json) = Check(input);
        await using var db = await dbFactory.CreateDbContextAsync(ct);
        if (await db.CompetitiveBuilds.CountAsync(b => b.SpeciesId == species && b.DeletedAt == null, ct) >= MaxPerSpecies
            || await db.CompetitiveBuilds.CountAsync(b => b.DeletedAt == null, ct) >= MaxPerAccount)
            throw new BuildException("too_many_builds");
        var now = time.GetUtcNow();
        var build = new CompetitiveBuild
        {
            Id = Guid.NewGuid(), SpeciesId = species, FormId = input.FormId, Format = input.Format!, Name = name, BuildJson = json,
            CreatedAt = now, UpdatedAt = now,
        };
        db.CompetitiveBuilds.Add(build);
        await db.SaveChangesAsync(ct);
        return View(build);
    }

    public async Task<BuildView> UpdateAsync(Guid id, BuildInput input, CancellationToken ct)
    {
        var (name, json) = Check(input);
        await using var db = await dbFactory.CreateDbContextAsync(ct);
        var build = await FindAsync(db, id, ct);
        (build.Name, build.FormId, build.Format, build.BuildJson) = (name, input.FormId, input.Format!, json);
        build.UpdatedAt = time.GetUtcNow();
        await db.SaveChangesAsync(ct);
        return View(build);
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct)
    {
        await using var db = await dbFactory.CreateDbContextAsync(ct);
        var build = await FindAsync(db, id, ct);
        build.DeletedAt = build.UpdatedAt = time.GetUtcNow();
        await db.SaveChangesAsync(ct);
    }

    private static async Task<CompetitiveBuild> FindAsync(TradeRockDb db, Guid id, CancellationToken ct) =>
        await db.CompetitiveBuilds.SingleOrDefaultAsync(b => b.Id == id && b.DeletedAt == null, ct) ?? throw new BuildException("build_not_found");

    private static BuildView View(CompetitiveBuild b) => new(b.Id, b.SpeciesId, b.FormId, b.Format, b.Name,
        JsonSerializer.Deserialize<BuildSpec>(b.BuildJson, JsonSerializerOptions.Web)!, b.CreatedAt, b.UpdatedAt);

    /// <summary>Para a sincronização: a montagem vale, e está escrita exatamente como este lado escreveria.</summary>
    public static bool IsCanonical(int species, int formId, string? format, string? name, string? json)
    {
        try
        {
            return species is >= 1 and <= 5000 && json is not null
                && Check(new(name, format, formId, JsonSerializer.Deserialize<BuildSpec>(json, JsonSerializerOptions.Web))) == (name, json);
        }
        catch (Exception ex) when (ex is BuildException or JsonException)
        {
            return false;
        }
    }

    private static (string Name, string Json) Check(BuildInput input)
    {
        var name = input.Name?.Trim() ?? "";
        if (name.Length is 0 or > MaxName)
            throw new BuildException("invalid_name");
        if (!CompetitiveService.KnownFormat(input.Format))
            throw new BuildException("unknown_format");
        if (input.FormId is < 0 or > 1_000_000 || input.Build is not { } b
            || b.Nickname?.Length > 24 || b.Level is < 1 or > 100 || b.Gender is not (null or "male" or "female")
            || !IsId(b.Item) || !IsId(b.Nature) || !IsId(b.Tera) || b.Ability is < 0 or > 5000 || b.DynamaxLevel is < 0 or > 10
            || !InRange(b.Moves, 4, 5000) || !InRange(b.Points, 6, ushort.MaxValue) || !InRange(b.Ivs, 6, 31))
            throw new BuildException("invalid_build");
        return (name, JsonSerializer.Serialize(b, JsonSerializerOptions.Web));

        static bool IsId(string? id) => id is null || id.Length is > 0 and <= 40 && id.All(c => c is (>= 'a' and <= 'z') or (>= '0' and <= '9'));
        static bool InRange(IReadOnlyList<int>? values, int count, int max) => values?.Count == count && values.All(v => v >= 0 && v <= max);
    }
}
