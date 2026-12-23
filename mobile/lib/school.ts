// The owner's account can read every school, so lists say which school they are for. For students the
// database already limits this; for the owner it keeps other schools out of the everyday screens.
let mine: string | null = null;

export function setMySchool(id: string | null) {
  mine = id;
}

export function atMySchool<Q>(query: Q): Q {
  // The query builder's own types are too deep to spell out here.
  return mine ? (query as unknown as { eq: (column: string, value: string) => Q }).eq('school_id', mine) : query;
}
