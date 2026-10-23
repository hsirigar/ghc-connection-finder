#!/bin/bash
# End-to-end check against a REAL running server (npm run dev, or a deployed
# instance via BASE=...). Covers the signup -> verify -> card -> documents QR
# -> memory-layer path, plus the invariants that must never regress:
#   - the printed QR keeps working: /c/<cardSlug> is never redirected and the
#     slug never changes, whatever the owner edits or rotates
#   - documents are not public; one person's token cannot read another's files
#   - no email address appears in any output
# and that the unlinked GHC pages redirect instead of rendering (Phase 45).
#
#   npm run e2e                      # against http://localhost:3000 + local DB
#
# Test rows use @ghc-e2e.example.org addresses and are deleted at the end
# (repo convention). PSQL is only needed for the DB-side assertions and the
# cleanup; point it at whichever database the server under test is using.
BASE=${BASE:-http://localhost:3000}
PSQL="${PSQL_BIN:-/opt/homebrew/opt/postgresql@17/bin/psql} -p ${PGPORT:-5433} -d ${PGDATABASE:-ghc_dev} -tAc"
TMP=$(mktemp -d)
PASS=0; FAIL=0
ok(){ PASS=$((PASS+1)); echo "  PASS  $1"; }
bad(){ FAIL=$((FAIL+1)); echo "  FAIL  $1  ($2)"; }
check(){ if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected '$3' got '$2'"; fi; }
json(){ python3 -c "import sys,json;print(json.load(sys.stdin).get('$1',''))"; }

E1="alpha@ghc-e2e.example.org"
E2="beta@ghc-e2e.example.org"

# The suite signs up three times per run and the limiter allows 10 submissions
# per IP per hour, so repeated runs would fail on rate limiting rather than on
# anything real. Clear the recent ledger first, but only ever against localhost:
# on a deployed instance the limiter is a live defence, not test scaffolding.
case "$BASE" in
  *localhost*|*127.0.0.1*)
    $PSQL "delete from \"SubmissionLog\" where created_at > now() - interval '1 hour'" > /dev/null
    ;;
  *)
    echo "  NOTE  remote target: rate-limit ledger left alone (a run may hit limits)"
    ;;
esac

echo "=== 1. signup + verification ==="
sign(){ curl -s -X POST $BASE/api/attendees -H "Content-Type: application/json" -d "{\"name\":\"$1\",\"realEmail\":\"$2\",\"linkedinUrl\":\"https://www.linkedin.com/in/$3\"}"; }
R1=$(sign "Alpha E2E" "$E1" alpha-e2e); R2=$(sign "Beta E2E" "$E2" beta-e2e)
echo "$R1" | grep -q '"ok":true' && ok "account 1 created (name, email, LinkedIn only)" || bad "account 1 created" "$R1"
echo "$R2" | grep -q '"ok":true' && ok "account 2 created" || bad "account 2 created" "$R2"

T1TOK=$($PSQL "select token from \"VerificationToken\" where email='$E1' order by created_at desc limit 1")
T2TOK=$($PSQL "select token from \"VerificationToken\" where email='$E2' order by created_at desc limit 1")
[ ${#T1TOK} -ge 40 ] && ok "verification token is long/random (${#T1TOK} chars)" || bad "verification token entropy" "len=${#T1TOK}"

V1=$(curl -s -X POST $BASE/api/verify -H "Content-Type: application/json" -d "{\"token\":\"$T1TOK\"}")
V2=$(curl -s -X POST $BASE/api/verify -H "Content-Type: application/json" -d "{\"token\":\"$T2TOK\"}")
A1=$(echo "$V1" | json accessToken)
A2=$(echo "$V2" | json accessToken)
[ ${#A1} -ge 40 ] && ok "access token is long/random (${#A1} chars)" || bad "access token entropy" "len=${#A1}"
REUSE=$(curl -s -o /dev/null -w "%{http_code}" -X POST $BASE/api/verify -H "Content-Type: application/json" -d "{\"token\":\"$T1TOK\"}")
check "verification link is single-use" "$REUSE" "400"

SLUG=$($PSQL "select card_slug from \"Attendee\" where real_email='$E1'")
[ ${#SLUG} -ge 16 ] && ok "card slug is random (${#SLUG} chars)" || bad "card slug entropy" "len=${#SLUG}"

echo "=== 2. profile: save, partial re-signup, slug untouched ==="
P=$(curl -s -X PUT "$BASE/api/me?token=$A1" -H "Content-Type: application/json" \
  -d '{"name":"Alpha E2E","linkedinUrl":"https://www.linkedin.com/in/alpha-e2e","organization":"E2E University","freeTextGoal":"a new-grad ML role","topicsOfInterest":["AI"]}')
echo "$P" | grep -q '"ok":true' && ok "profile saves" || bad "profile saves" "$P"
ME=$(curl -s "$BASE/api/me?token=$A1")
check "organization round-trips" "$(echo "$ME" | json organization)" "E2E University"
EMB=$($PSQL "select embedding is not null from \"Attendee\" where real_email='$E1'")
check "owner embedding computed on save (people sort)" "$EMB" "t"
# Re-signing up with a known email defers the change to the owner's inbox and
# must not blank fields the signup form never asked about.
sign "Alpha Renamed" "$E1" alpha-e2e > /dev/null
T3TOK=$($PSQL "select token from \"VerificationToken\" where email='$E1' and used_at is null order by created_at desc limit 1")
check "re-signup does not change the profile before confirmation" "$(curl -s "$BASE/api/me?token=$A1" | json name)" "Alpha E2E"
curl -s -o /dev/null -X POST $BASE/api/verify -H "Content-Type: application/json" -d "{\"token\":\"$T3TOK\"}"
ME=$(curl -s "$BASE/api/me?token=$A1")
check "confirmed re-signup applies the new name" "$(echo "$ME" | json name)" "Alpha Renamed"
check "confirmed re-signup keeps fields it did not send" "$(echo "$ME" | json organization)" "E2E University"
check "card slug unchanged by profile edits" "$($PSQL "select card_slug from \"Attendee\" where real_email='$E1'")" "$SLUG"

echo "=== 3. card: a public link and a document ==="
printf '%%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%%%EOF\n' > "$TMP/resume.pdf"
python3 -c "
import base64
png=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==')
open('$TMP/photo.png','wb').write(png)"
DOCID=$(curl -s -X POST "$BASE/api/card/upload?token=$A1" -F purpose=document -F file=@"$TMP/resume.pdf" | json fileId)
PHOTOID=$(curl -s -X POST "$BASE/api/card/upload?token=$A1" -F purpose=photo -F file=@"$TMP/photo.png" | json fileId)
[ -n "$DOCID" ] && ok "document uploaded" || bad "document uploaded" "no id"
[ -n "$PHOTOID" ] && ok "photo uploaded" || bad "photo uploaded" "no id"
curl -s -X PUT "$BASE/api/card?token=$A1" -H "Content-Type: application/json" \
  -d "{\"items\":[{\"id\":\"i1\",\"kind\":\"github\",\"title\":\"GitHub\",\"url\":\"https://github.com/alpha\"},{\"id\":\"i2\",\"kind\":\"document\",\"title\":\"Resume\",\"fileId\":\"$DOCID\"},{\"id\":\"i3\",\"kind\":\"other\",\"title\":\"Secret doc link\",\"url\":\"https://example.com/private\",\"visibility\":\"private\"}]}" > "$TMP/card.json"
DEFVIS=$(python3 -c "import json;d=json.load(open('$TMP/card.json'));print([i.get('visibility') for i in d['items'] if i['kind']=='document'][0])")
check "document defaults to the documents QR only" "$DEFVIS" "docs"
check "card slug unchanged by card edits" "$($PSQL "select card_slug from \"Attendee\" where real_email='$E1'")" "$SLUG"
DSLUG=$(curl -s "$BASE/api/card?token=$A1" | json docsSlug)

echo "=== 4. the printed QR (/c/<slug>) ==="
CODEC=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/c/$SLUG")
check "open card answers 200 directly (no redirect)" "$CODEC" "200"
CARD=$(curl -s "$BASE/c/$SLUG")
echo "$CARD" | grep -q "GitHub" && ok "public link shows on card" || bad "public link shows" "missing"
echo "$CARD" | grep -q "E2E University" && ok "card shows the owner's organization" || bad "organization on card" "missing"
echo "$CARD" | grep -qiE "Grace Hopper|GHC" && bad "card must not mention GHC" "found it" || ok "card has no GHC wording"
echo "$CARD" | grep -q "$DOCID" && bad "document id must not appear on open card" "found $DOCID" || ok "document absent from open card"
echo "$CARD" | grep -q "Secret doc link" && bad "private item must be hidden" "found it" || ok "private item absent from card"
DCARD=$(curl -s "$BASE/c/$DSLUG")
echo "$DCARD" | grep -q "$DOCID" && ok "documents QR shows the document" || bad "documents QR shows document" "missing"

echo "=== 5. documents stay private ==="
check "anonymous document fetch blocked" "$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/files/$DOCID")" "404"
check "other user's token cannot read the document" "$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/files/$DOCID?token=$A2")" "404"
check "owner can read their own document" "$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/files/$DOCID?token=$A1")" "200"
check "documents slug fetches the document" "$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/files/$DOCID?c=$DSLUG")" "200"
check "open-card slug cannot fetch the document" "$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/files/$DOCID?c=$SLUG")" "404"
check "photo stays public (it is on the card)" "$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/files/$PHOTOID")" "200"
HDRS=$(curl -s -D - -o /dev/null "$BASE/api/files/$DOCID?token=$A1")
echo "$HDRS" | grep -qi "content-disposition: attachment" && ok "document served as attachment" || bad "attachment disposition" "missing"
echo "$HDRS" | grep -qi "cache-control: private, no-store" && ok "document served no-store" || bad "no-store" "missing"
curl -s -o /dev/null -X POST "$BASE/api/card/rotate-docs?token=$A1"
check "rotated documents slug stops fetching" "$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/files/$DOCID?c=$DSLUG")" "404"
check "rotating documents leaves the printed card slug alone" "$($PSQL "select card_slug from \"Attendee\" where real_email='$E1'")" "$SLUG"
check "printed card still answers after rotation" "$(curl -s -o /dev/null -w "%{http_code}" "$BASE/c/$SLUG")" "200"

echo "=== 6. My people, tagged by event ==="
PEOPLE=$(curl -s "$BASE/api/people?token=$A1")
echo "$PEOPLE" | grep -q '"events":\[\]' && ok "no events before any contact" || bad "empty events list" "$PEOPLE"
C1=$(curl -s -X POST "$BASE/api/people?token=$A1" -H "Content-Type: application/json" -d '{"name":"E2E Contact","eventName":"E2E Conf 2026"}')
echo "$C1" | grep -q '"ok":true' && ok "add a contact with an event" || bad "add contact" "$C1"
C2=$(curl -s -X POST "$BASE/api/people?token=$A1" -H "Content-Type: application/json" -d '{"name":"E2E No Event"}')
echo "$C2" | grep -q '"ok":true' && ok "add a contact with no event" || bad "add contact, no event" "$C2"
check "a contact with no event is stored blank, not \"GHC 26\"" "$($PSQL "select event_name from \"Contact\" where name='E2E No Event'")" ""
SUM=$(curl -s "$BASE/api/people/summary?token=$A1")
check "debrief defaults to the most recent event" "$(echo "$SUM" | json eventName)" "E2E Conf 2026"
check "debrief counts that event only" "$(echo "$SUM" | json total)" "1"
# Scanning: account 2 saves account 1 from their card.
MET=$(curl -s -X POST "$BASE/api/people?token=$A2" -H "Content-Type: application/json" -d "{\"name\":\"Alpha Renamed\",\"linkedAttendeeId\":\"$($PSQL "select id from \"Attendee\" where real_email='$E1'")\",\"eventName\":\"E2E Conf 2026\"}")
echo "$MET" | grep -q '"ok":true' && ok "scanner saves the card owner to My people" || bad "scan capture" "$MET"
echo "$(curl -s "$BASE/api/people?token=$A2")" | grep -qi "ghc-e2e.example.org" && bad "emails must never appear in people output" "leaked" || ok "no emails in people output"

echo "=== 7. pages, and the unlinked GHC routes ==="
for path in / /about /card /login /delete-my-data; do
  check "page $path" "$(curl -s -o /dev/null -w "%{http_code}" "$BASE$path")" "200"
done
for p in "/me/$A1" "/me/$A1/card" "/people/$A1"; do
  check "owner page ${p%%/$A1*}" "$(curl -s -o /dev/null -w "%{http_code}" "$BASE$p")" "200"
done
redir(){ curl -s -o /dev/null -w "%{http_code} %{redirect_url}" "$BASE$1" | sed "s|$BASE||"; }
check "old match link goes to My people" "$(redir "/matches/$A1")" "307 /people/$A1"
check "old plan link goes to My people" "$(redir "/plan/$A1")" "307 /people/$A1"
check "/attend goes to signup" "$(redir /attend)" "307 /card"
check "/other goes to signup" "$(redir /other)" "307 /card"
for path in /speak /company /event /directory/speakers /directory/companies/x "/speaker/x"; do
  check "$path goes home" "$(redir "$path")" "307 /"
done
HOME_HTML=$(curl -s "$BASE/")
echo "$HOME_HTML" | grep -qiE "Grace Hopper|Anaheim|GHC 26" && bad "home must not mention GHC" "found it" || ok "home has no GHC wording"
HEALTH=$(curl -s "$BASE/api/health")
echo "$HEALTH" | grep -q '"db":"up"' && ok "health check up" || bad "health" "$HEALTH"
echo "$HEALTH" | grep -q "syncStale" && bad "health must not report the retired sync" "found syncStale" || ok "health has no sync fields"
ABOUT=$(curl -s "$BASE/about")
echo "$ABOUT" | grep -qi "third-party AI" && ok "About discloses AI processing" || bad "AI disclosure" "missing"
echo "$ABOUT" | grep -qiE "groq|llama|whisper|openai" && bad "About should not name vendors/models" "found one" || ok "About names no specific models"
echo "$(curl -s "$BASE/c/$SLUG")" | grep -qi "ghc-e2e.example.org" && bad "emails must not appear on card" "leaked" || ok "no emails on public card"

echo "=== 8. cleanup ==="
$PSQL "delete from \"Attendee\" where real_email like '%ghc-e2e.example.org'" > /dev/null
check "test accounts removed" "$($PSQL "select count(*) from \"Attendee\" where real_email like '%ghc-e2e.example.org'")" "0"
check "contacts cascade-deleted" "$($PSQL "select count(*) from \"Contact\" where name like 'E2E %' or name='Alpha Renamed'")" "0"
check "files cascade-deleted" "$($PSQL "select count(*) from \"StoredFile\" where id in ('$DOCID','$PHOTOID')")" "0"
$PSQL "delete from \"VerificationToken\" where email like '%ghc-e2e.example.org'" > /dev/null
rm -rf "$TMP"

echo
echo "===================="
echo "PASS: $PASS   FAIL: $FAIL"
[ "$FAIL" -eq 0 ] || exit 1
