import { spriteUrl, trainerSpriteUrl } from '../lib/api'

/**
 * Sprite de um treinador (D43). Sem sprite, o primeiro Pokémon do time (lutas contra Totem, Titan, Nobre...); sem os
 * dois, um ícone de pessoa. O quadro tem tamanho fixo para a lista não pular enquanto a imagem carrega.
 */
export default function TrainerSprite({
  sprite,
  species,
  size = 56,
  className = '',
}: {
  sprite?: string | null
  species?: number | null
  size?: number
  className?: string
}) {
  const box = `pixelated shrink-0 object-contain ${className}`
  const style = { width: size, height: size }
  if (sprite) return <img src={trainerSpriteUrl(sprite)} alt="" style={style} className={box} loading="lazy" />
  if (species) return <img src={spriteUrl(species)} alt="" style={style} className={box} loading="lazy" />
  return (
    <span aria-hidden style={style} className={`grid place-items-center text-muted ${className}`}>
      <span className="icon" style={{ fontSize: Math.round(size * 0.6) }}>
        person
      </span>
    </span>
  )
}
