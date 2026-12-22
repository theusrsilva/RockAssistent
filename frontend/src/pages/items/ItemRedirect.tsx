import { Navigate, useLocation, useParams } from 'react-router'

/**
 * Endereço antigo da ficha (/pokedex/item/82?game=frlg), usado pelos links da Pokédex: vai para a Itemdex sem deixar uma
 * entrada no histórico, senão o Voltar cairia aqui e iria para a ficha de novo.
 */
export default function ItemRedirect() {
  const { id = '' } = useParams()
  const { search, hash, state } = useLocation()
  return <Navigate to={{ pathname: `/itemdex/${encodeURIComponent(id)}`, search, hash }} state={state} replace />
}
