# Folding duplicate business rows

`node scripts/fold-duplicates.mjs` prints what it would fold. `--apply` rewrites
`public/businesses.json` and appends to `docs/business-folds.json`, which holds both ids, the
distance and the reason for every fold, so the change is auditable rather than invisible.

## The rule

A pair folds when **one name contains the other**, they are the **same place** (within 25 m, or the
same door number), and the **categories relate** (the same category key, or one row's category word
appears in the other's name).

A pair also folds when the two names leave the **same core** once the generic words are stripped,
they share a category, and they are within 25 m. This is what catches two spellings of one place:
"Lawson's Bay Post Office" and "Post Office-Lawsonsbay Colony" both leave `lawsonsbay`.

**Distance alone never folds.** Bean Board and Bean Board - MVP are 2,481 m apart and are branches.

**A place in its own right never folds.** If either row's category is in the list below, nothing
folds, whatever the names say. This is what keeps a playground out of the school next to it and a
statue out of its park.

## The generic words

Stripped from both names before the core comparison, in `GENERIC_WORDS` in the script:

    post office, postoffice, colony, medicals, medical, hospital, resort, dine in, dinein, tiles,
    park, museum, spa, hotel, bank, school, college, clinic, store, supermarket, restaurant, cafe,
    bakery, house, centre, center, branch, atm

**Adding a word here is how you widen the rule, and every word added merges more.** The first
version compared raw overlap and folded 39 pairs, including a rheumatology clinic into a
dermatologist because both contain "matolog". Every hospital on a street shares the word hospital;
stripping it is what stops them merging.

## Places in their own right

    playground, park, garden, ground, beach, museum, temple, church, mosque

## The survivor

The clean name wins over a descriptor-stuffed one (a pipe, a spaced dash, a trailing parenthetical),
then a row with a phone, then a row with an address. Between two clean names the longer one wins,
unless the extra text is a facility word (atm, branch, counter, outlet, kiosk), in which case the
parent name wins. Missing fields are carried across from the folded row, so nothing is lost but the
duplicate.

The script checks that `rows_before - rows_after == folds` before it writes.
