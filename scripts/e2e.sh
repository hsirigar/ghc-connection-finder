#!/bin/bash
# End-to-end check against a REAL running server (npm run dev, or a deployed
# instance via BASE=...). Covers the signup -> verify -> card -> selective
# sharing -> memory-layer path, plus the privacy invariants that must never
# regress: documents are not public, one person's token cannot read another's
# files, and no email address appears in any output.
#
#   npm run e2e                      # against http://localhost:3000 + local DB
#
# Test rows use @ghc-e2e.example.org addresses and are deleted at the end
# (repo convention). PSQL is only needed for the DB-side assertions and the
# cleanup; point it at whichever database the server under test is using.
BASE=${BASE:-http://localhost:3000}
PSQL="${PSQL_BIN:-/opt/homebrew/opt/postgresql@17/bin/psql} -p ${PGPORT:-5433} -d ${PGDATABASE:-ghc_dev} -tAc"
PASS=0; FAIL=0
ok(){ PASS=$((PASS+1)); echo "  PASS  $1"; }
bad(){ FAIL=$((FAIL+1)); echo "  FAIL  $1  ($2)"; }
check(){ if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected '$3' got '$2'"; fi; }

E1="alpha@ghc-e2e.example.org"
E2="beta@ghc-e2e.example.org"

# The suite signs up twice per run and the limiter allows 10 submissions per IP
# per hour, so a third run in an hour would fail on rate limiting rather than on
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
sign(){ curl -s -X POST $BASE/api/attendees -H "Content-Type: application/json" -d "{\"name\":\"$1\",\"realEmail\":\"$2\",\"linkedinUrl\":\"https://www.linkedin.com/in/$3\",\"eventRole\":\"attendee\",\"contactVisible\":true,\"topicsOfInterest\":[\"AI\"],\"goals\":[\"Full-time role\"]}"; }
R1=$(sign "Alpha E2E" "$E1" alpha-e2e); R2=$(sign "Beta E2E" "$E2" beta-e2e)
echo "$R1" | grep -q '"ok":true' && ok "attendee 1 created" || bad "attendee 1 created" "$R1"
echo "$R2" | grep -q '"ok":true' && ok "attendee 2 created" || bad "attendee 2 created" "$R2"

T1TOK=$($PSQL "select token from \"VerificationToken\" where email='$E1' order by created_at desc limit 1")
T2TOK=$($PSQL "select token from \"VerificationToken\" where email='$E2' order by created_at desc limit 1")
[ ${#T1TOK} -ge 40 ] && ok "verification token is long/random (${#T1TOK} chars)" || bad "verification token entropy" "len=${#T1TOK}"
case "$T1TOK" in c[a-z0-9]*) bad "verification token not a cuid" "looks like cuid: $T1TOK";; *) ok "verification token is not a cuid";; esac

V1=$(curl -s -X POST $BASE/api/verify -H "Content-Type: application/json" -d "{\"token\":\"$T1TOK\"}")
V2=$(curl -s -X POST $BASE/api/verify -H "Content-Type: application/json" -d "{\"token\":\"$T2TOK\"}")
A1=$(echo "$V1" | python3 -c "import sys,json;print(json.load(sys.stdin).get('accessToken',''))")
A2=$(echo "$V2" | python3 -c "import sys,json;print(json.load(sys.stdin).get('accessToken',''))")
[ ${#A1} -ge 40 ] && ok "access token is long/random (${#A1} chars)" || bad "access token entropy" "len=${#A1}"
REUSE=$(curl -s -o /dev/null -w "%{http_code}" -X POST $BASE/api/verify -H "Content-Type: application/json" -d "{\"token\":\"$T1TOK\"}")
check "verification link is single-use" "$REUSE" "400"

echo "=== 2. card: upload a document and a photo ==="
printf '%%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%%%EOF\n' > /tmp/e2e-resume.pdf
python3 -c "
import base64,sys
png=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==')
open('/tmp/e2e-photo.png','wb').write(png)"
DOC=$(curl -s -X POST "$BASE/api/card/upload?token=$A1" -F purpose=document -F file=@/tmp/e2e-resume.pdf)
PHOTO=$(curl -s -X POST "$BASE/api/card/upload?token=$A1" -F purpose=photo -F file=@/tmp/e2e-photo.png)
DOCID=$(echo "$DOC" | python3 -c "import sys,json;print(json.load(sys.stdin).get('fileId',''))")
PHOTOID=$(echo "$PHOTO" | python3 -c "import sys,json;print(json.load(sys.stdin).get('fileId',''))")
[ -n "$DOCID" ] && ok "document uploaded" || bad "document uploaded" "$DOC"
[ -n "$PHOTOID" ] && ok "photo uploaded" || bad "photo uploaded" "$PHOTO"
PURPOSES=$($PSQL "select purpose||':'||count(*) from \"StoredFile\" group by purpose order by purpose" | tr '\n' ' ')
echo "  (stored purposes: $PURPOSES)"

curl -s -X PUT "$BASE/api/card?token=$A1" -H "Content-Type: application/json" \
  -d "{\"items\":[{\"id\":\"i1\",\"kind\":\"github\",\"title\":\"GitHub\",\"url\":\"https://github.com/alpha\"},{\"id\":\"i2\",\"kind\":\"document\",\"title\":\"Resume\",\"fileId\":\"$DOCID\"},{\"id\":\"i3\",\"kind\":\"other\",\"title\":\"Secret doc link\",\"url\":\"https://example.com/private\",\"visibility\":\"private\"}]}" > /tmp/e2e-card.json
DEFVIS=$(python3 -c "import json;d=json.load(open('/tmp/e2e-card.json'));print([i.get('visibility') for i in d['items'] if i['kind']=='document'][0])")
check "document defaults to unlock-only" "$DEFVIS" "unlock"
SLUG=$($PSQL "select card_slug from \"Attendee\" where real_email='$E1'")
[ ${#SLUG} -ge 16 ] && ok "card slug is random (${#SLUG} chars)" || bad "card slug entropy" "len=${#SLUG}"

echo "=== 3. the locked document is really locked ==="
CARD=$(curl -s "$BASE/c/$SLUG")
echo "$CARD" | grep -q "GitHub" && ok "public link shows on card" || bad "public link shows" "missing"
echo "$CARD" | grep -q "$DOCID" && bad "document id must not appear unlocked" "found $DOCID in HTML" || ok "document id never sent to un-unlocked visitor"
echo "$CARD" | grep -q "Secret doc link" && bad "private item must be hidden" "found it" || ok "private item absent from card"
echo "$CARD" | grep -qi "shared on request" && ok "locked item advertised as request-only" || bad "locked item hint" "missing"
ANON=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/files/$DOCID")
check "anonymous document fetch blocked" "$ANON" "404"
CROSS=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/files/$DOCID?token=$A2")
check "other user's token cannot read the document" "$CROSS" "404"
OWNER=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/files/$DOCID?token=$A1")
check "owner can read their own document" "$OWNER" "200"
PHOTOPUB=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/files/$PHOTOID")
check "photo stays public (it is on the card)" "$PHOTOPUB" "200"
HDRS=$(curl -s -D - -o /dev/null "$BASE/api/files/$DOCID?token=$A1")
echo "$HDRS" | grep -qi "content-disposition: attachment" && ok "document served as attachment" || bad "attachment disposition" "missing"
echo "$HDRS" | grep -qi "cache-control: private, no-store" && ok "document served no-store" || bad "no-store" "missing"

echo "=== 4. unlock codes ==="
G=$(curl -s -X POST "$BASE/api/card/grants?token=$A1" -H "Content-Type: application/json" -d '{"ttlMinutes":15,"maxUses":1,"label":"e2e recruiter"}')
CODE=$(echo "$G" | python3 -c "import sys,json;print(json.load(sys.stdin)['grant']['code'])")
[ ${#CODE} -eq 6 ] && ok "unlock code is 6 characters ($CODE)" || bad "code length" "$G"
BADCODE=$(curl -s "$BASE/c/$SLUG?k=ZZZZZZ")
echo "$BADCODE" | grep -q "$DOCID" && bad "wrong code must not unlock" "leaked" || ok "wrong code does not unlock"
echo "$BADCODE" | grep -qi "not valid" && ok "wrong code shows an error" || bad "wrong code error" "missing"
GOOD=$(curl -s "$BASE/c/$SLUG?k=$CODE")
echo "$GOOD" | grep -q "$DOCID" && ok "valid code reveals the document" || bad "valid code reveals" "not found"
echo "$GOOD" | grep -qi "Unlocked for you" && ok "unlock confirmation shown" || bad "unlock confirmation" "missing"
USED=$($PSQL "select uses from \"FileGrant\" where code='$CODE'")
check "one visit counts as one use" "$USED" "1"
FILEK=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/files/$DOCID?k=$CODE")
check "the person it was given to can still download it (1-use code)" "$FILEK" "200"
SPENT=$(curl -s "$BASE/c/$SLUG?k=$CODE")
echo "$SPENT" | grep -q "$DOCID" && bad "spent code must stop working" "still unlocks" || ok "spent code (1 of 1 used) stops working"
$PSQL "update \"FileGrant\" set last_used_at = now() - interval '30 minutes' where code='$CODE'" > /dev/null
SPENTFILE=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/files/$DOCID?k=$CODE")
check "spent code stops fetching once the grace window passes" "$SPENTFILE" "404"

G2=$(curl -s -X POST "$BASE/api/card/grants?token=$A1" -H "Content-Type: application/json" -d '{"ttlMinutes":15,"maxUses":3}')
CODE2=$(echo "$G2" | python3 -c "import sys,json;print(json.load(sys.stdin)['grant']['code'])")
GID2=$(echo "$G2" | python3 -c "import sys,json;print(json.load(sys.stdin)['grant']['id'])")
curl -s -o /dev/null -X DELETE "$BASE/api/card/grants?token=$A1&id=$GID2"
REVOKED=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/files/$DOCID?k=$CODE2")
check "revoked code cannot fetch the file" "$REVOKED" "404"
CROSSGRANT=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE/api/card/grants?token=badtoken")
check "grants require a valid token" "$CROSSGRANT" "401"

echo "=== 5. expiry ==="
$PSQL "update \"FileGrant\" set expires_at = now() - interval '1 minute', uses = 0 where attendee_id = (select id from \"Attendee\" where real_email='$E1')" > /dev/null
EXPCODE=$($PSQL "select code from \"FileGrant\" where attendee_id=(select id from \"Attendee\" where real_email='$E1') limit 1")
EXPIRED=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/files/$DOCID?k=$EXPCODE")
check "expired code cannot fetch the file" "$EXPIRED" "404"

echo "=== 6. rest of the app still works ==="
for path in / /about /event /attend /card /directory/speakers /directory/companies /login /delete-my-data /other /speak /company; do
  CODEP=$(curl -s -o /dev/null -w "%{http_code}" "$BASE$path")
  [ "$CODEP" = "200" ] && ok "page $path" || bad "page $path" "$CODEP"
done
for p in "/matches/$A1" "/plan/$A1" "/me/$A1" "/me/$A1/card" "/people/$A1"; do
  CODEP=$(curl -s -o /dev/null -w "%{http_code}" "$BASE$p")
  [ "$CODEP" = "200" ] && ok "owner page ${p%%/$A1*}" || bad "owner page $p" "$CODEP"
done
BADTOK=$(curl -s "$BASE/matches/not-a-real-token")
echo "$BADTOK" | grep -qi "Page not found" && ok "bogus token shows the not-found message" || bad "bogus token message" "missing"
echo "$BADTOK" | grep -qiE "match|speaker card|%" | grep -qi "score" && bad "bogus token must not render matches" "rendered" || ok "bogus token renders no match data"
ABOUT=$(curl -s "$BASE/about")
echo "$ABOUT" | grep -qi "third-party AI" && ok "About discloses AI processing" || bad "AI disclosure" "missing"
echo "$ABOUT" | grep -qiE "groq|llama|whisper|openai" && bad "About should not name vendors/models" "found one" || ok "About names no specific models"
PEOPLE=$(curl -s "$BASE/api/people?token=$A1")
echo "$PEOPLE" | grep -q "contacts" && ok "memory layer API responds" || bad "memory layer API" "$PEOPLE"
MET=$(curl -s -X POST "$BASE/api/people?token=$A1" -H "Content-Type: application/json" -d '{"name":"E2E Contact","linkedinUrl":"https://www.linkedin.com/in/e2e-contact"}')
echo "$MET" | grep -q '"ok":true' && ok "capture a contact" || bad "capture a contact" "$MET"
PLAN=$(curl -s "$BASE/api/plan?token=$A1")
echo "$PLAN" | grep -q "items" && ok "plan API responds" || bad "plan API" "$PLAN"
DIR=$(curl -s "$BASE/api/directory/attendees?token=$A1")
echo "$DIR" | grep -q "attendees" && ok "gated attendee directory responds" || bad "directory API" "$DIR"
echo "$DIR" | grep -qi "ghc-e2e.example.org" && bad "emails must never appear in API output" "leaked" || ok "no emails in directory output"
CARDPUB=$(curl -s "$BASE/c/$SLUG")
echo "$CARDPUB" | grep -qi "ghc-e2e.example.org" && bad "emails must not appear on card" "leaked" || ok "no emails on public card"

echo "=== 7. cleanup ==="
$PSQL "delete from \"Attendee\" where real_email like '%ghc-e2e.example.org'" > /dev/null
LEFT=$($PSQL "select count(*) from \"Attendee\" where real_email like '%ghc-e2e.example.org'")
GLEFT=$($PSQL "select count(*) from \"FileGrant\"")
FLEFT=$($PSQL "select count(*) from \"StoredFile\"")
check "test attendees removed" "$LEFT" "0"
check "grants cascade-deleted" "$GLEFT" "0"
check "files cascade-deleted" "$FLEFT" "0"
rm -f /tmp/e2e-resume.pdf /tmp/e2e-photo.png /tmp/e2e-card.json

echo
echo "===================="
echo "PASS: $PASS   FAIL: $FAIL"
[ "$FAIL" -eq 0 ] || exit 1
