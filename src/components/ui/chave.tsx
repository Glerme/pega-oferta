/** Chave de liga e desliga. */
export function Chave({ ligada, rotulo, onClick, disabled }: { ligada: boolean; rotulo: string; onClick: () => void; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={ligada} aria-label={rotulo} onClick={onClick} disabled={disabled} className="chave" />;
}
