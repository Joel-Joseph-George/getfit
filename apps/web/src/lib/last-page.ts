/**
 * The page someone was on before they opened Send feedback (#164). It's the address as
 * router.tsx has it ("/gym/workouts/$sessionId"), so nothing in it is about the person.
 */

let last: string | undefined;

/** The way to Send feedback goes through You, so neither says anything. */
export function rememberPage(page: string | undefined): void {
  if (page && page !== "/you" && page !== "/feedback") last = page;
}

export const lastPage = (): string | undefined => last;
