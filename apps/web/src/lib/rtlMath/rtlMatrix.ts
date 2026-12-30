// A deliberately bounded rectangular matrix, in logical source order.
// RTL layout places the first column at the right; rows remain top-to-bottom.
const ENVIRONMENTS = ['matrix','pmatrix','bmatrix','vmatrix','Vmatrix'] as const;
export type MatrixEnvironment = typeof ENVIRONMENTS[number];
export function isMatrixEnvironment(value:string):value is MatrixEnvironment {
  return ENVIRONMENTS.some(env=>env===value);
}
/** Only already-rendered internal AST cells, not author HTML, enter here. */
export function renderRtlMatrix(environment:MatrixEnvironment,rows:string[][]):string {
  const delimiter=environment==='matrix'?'':'<span class="almeaa-rtl-matrix-delimiter" aria-hidden="true"></span>';
  const table=rows.map(row=>'<span role="row" class="almeaa-rtl-matrix-row">'+row.map(cell=>
    '<span role="cell" class="almeaa-rtl-matrix-cell">'+cell+'</span>').join('')+'</span>').join('');
  return '<span dir="rtl" class="almeaa-rtl-matrix almeaa-rtl-matrix--'+environment+'">'+
    delimiter+'<span role="table" aria-label="مصفوفة رياضية" class="almeaa-rtl-matrix-table">'+table+'</span>'+delimiter+'</span>';
}
