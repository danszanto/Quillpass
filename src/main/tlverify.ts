import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'

// Checking the TeX Live package catalogue's signature (security audit #12). tlmgr verifies the catalogue's checksum
// file against TeX Live's GPG signature, and from there every package it downloads against that catalogue, but only if
// it can run gpg, and TinyTeX on Windows (and every Mac) has none: it went on unverified. tlmgr runs whatever program
// TL_GNUPG names as "gpg" and only reads its exit code and status file, so Quillpass gives it this small verifier: a
// Perl script (TinyTeX always has Perl, since tlmgr is Perl) that checks an RSA signature against TeX Live's
// distribution key, pinned below. tlmgr refuses a catalogue only when gpg says the signature is bad: for a key gpg doesn't
// know, or an expired or revoked one, it prints a note and goes on (even with `--verify-repo=all`, which only makes a
// missing gpg fatal). So this verifier has two answers, good and BADSIG, and never reports the others (audit #26).

// The "TeX Live Distribution" key: the primary key and its signing subkey (the one that signs tlnet; TeX Live
// extends its expiry every year, the key itself stays). Copied from TinyTeX's tlpkg/gpg/pubring.gpg and checked to be
// the same as https://tug.org/texlive/files/texlive.asc. If TeX Live ever signs with a new key, installs are refused
// until it is added here.
// ponytail: pinned keys, not TinyTeX's keyring: nothing to parse at run time; a key change needs a Quillpass update.
const KEYS: Array<{ fpr: string; n: string }> = [
  { fpr: 'C78B82D8C79512F79CC0D7C80D5E5D9106BAB6BC', n: 'f0f9dd70fdbd8229a59344b8041e81a9d683f5b4f2fbeb65006a7372b6714649fd048bdf387625f1463f47124a18268824d932806c0ba466225f2d00ab585901eded7886d283bc260c85697c64e20d70067067924b598d0a7ca467ea98db06489082adb61561c996dfe1db57303a07fbd8de2514c98e784ae9234cec93e5aade8fd640462c2c056484f47019cd8e2b45f5b47e61aefd3c1c761d9bb49b60132b8e07597004d416c72385c52017501fcf864a0e7fe9029557e1ce7fddbb24918dce7272789345c2b2e9fa0a76d0dde6171437026f7ad9b0cbd067b447ca6ddaad3075e3ba25b3348272b596ba108f19573065089d9c080f3117711d55e0379a89' },
  { fpr: 'D8F2F86057A857E42A88106A4CE1877E19438C70', n: 'bfa27b1f530a633a33732c7943b1c6070c4ed67c3f0a0f29318b715036a1c9eb89f75fb1da3577ab2854f8e19b51ea03c05d520da8e18b5fbafc5fbc94a85d2512186629aed26dacbe5595c783a074375ad1585b8317a7e3e7a580bcd7c9b5c7ae774fdc3ccace52bf5d17a62acbeef95695096c44b113a615a3f074935ad2c5db8737eb731d6e73754a0268629bc78531cf27a317219e1c1f5de9585b00b294b7d68007f044b5687de7864c86e05374582238be66505857f19a6ba11002e9927e48513353cf9a54cff4dc7921960da87852af6d1e7da102cdb39d4cc418c65d597580b607deb8be82e696344bd22a611c233b4b46266458618596360b8606e1' }
]

// gpg's interface, as much as tlmgr uses: `--version`, and `[options] --status-file F --verify SIG FILE`.
// Exit 0 and GOODSIG/VALIDSIG for a good signature by a pinned key; anything else, another key included, is BADSIG.
export const VERIFIER = String.raw`#!/usr/bin/perl
# Written by Quillpass (src/main/tlverify.ts); stands in for gpg when tlmgr checks TeX Live's signature.
use strict; use warnings;
use MIME::Base64 qw(decode_base64); use Digest::SHA; use Math::BigInt;
my %KEYS = (__KEYS__);
my %DI = (8 => '3031300d060960864801650304020105000420', 9 => '3041300d060960864801650304020205000430', 10 => '3051300d060960864801650304020305000440');
my %HASH = (8 => 256, 9 => 384, 10 => 512);
if (grep { $_ eq '--version' } @ARGV) { print "gpg (GnuPG) 2.4.0 (Quillpass verifier)\n"; exit 0 }
my ($status, $sigf, $dataf);
for (my $i = 0; $i < @ARGV; $i++) {
  if ($ARGV[$i] eq '--status-file') { $status = $ARGV[++$i] }
  elsif ($ARGV[$i] =~ /^--(homedir|keyring)$/) { $i++ }
  elsif ($ARGV[$i] eq '--verify') { ($sigf, $dataf) = @ARGV[$i + 1, $i + 2]; last }
}
sub done { my ($code, $line) = @_; if ($status && open(my $s, '>', $status)) { print $s $line; close $s } print STDERR $line; exit $code }
sub slurp { my $f = shift; open(my $h, '<:raw', $f) or done(2, "[GNUPG:] ERROR open $f\n"); local $/; my $d = <$h>; close $h; $d // '' }
done(2, "[GNUPG:] ERROR usage\n") unless $sigf && $dataf;
# the armored signature: base64 between the blank line after the header and the checksum line
my @l = split /\r?\n/, slurp($sigf); my ($in, $b64) = (0, '');
for (@l) { if (!$in) { $in = 1 if /^\s*$/; next } last if /^=|^-----END/; $b64 .= $_ }
my $p = decode_base64($b64);
done(1, "[GNUPG:] BADSIG 0 malformed\n") if length($p) < 12;
my $c = ord(substr($p, 0, 1)); my ($tag, $len, $h);
if ($c & 0x40) { $tag = $c & 0x3f; my $o = ord(substr($p, 1, 1));
  if ($o < 192) { ($len, $h) = ($o, 2) } elsif ($o < 224) { ($len, $h) = ((($o - 192) << 8) + ord(substr($p, 2, 1)) + 192, 3) } else { ($len, $h) = (unpack('N', substr($p, 2, 4)), 6) } }
else { $tag = ($c >> 2) & 15; my $lt = $c & 3; $h = (2, 3, 5)[$lt] // 0;
  $len = $lt == 0 ? ord(substr($p, 1, 1)) : $lt == 1 ? unpack('n', substr($p, 1, 2)) : unpack('N', substr($p, 1, 4)) }
my $b = substr($p, $h, $len);
my ($ver, $type, $pk, $ha) = map { ord(substr($b, $_, 1)) } 0 .. 3;
done(1, "[GNUPG:] BADSIG 0 unsupported\n") unless $tag == 2 && $ver == 4 && ($type == 0 || $type == 1) && $pk == 1 && $DI{$ha};
my $hl = unpack('n', substr($b, 4, 2)); my $hashed = substr($b, 0, 6 + $hl);
my $ul = unpack('n', substr($b, 6 + $hl, 2)); my $unhashed = substr($b, 8 + $hl, $ul);
my $rest = substr($b, 8 + $hl + $ul); my $left16 = substr($rest, 0, 2);
my $bits = unpack('n', substr($rest, 2, 2)); my $s = substr($rest, 4, int(($bits + 7) / 8));
# who signed: the issuer fingerprint (subpacket 33) or key ID (16)
my $issuer = '';
for my $sp (substr($hashed, 6), $unhashed) { my $q = 0;
  while ($q < length $sp) { my $o = ord(substr($sp, $q, 1)); my ($sl, $sh);
    if ($o < 192) { ($sl, $sh) = ($o, 1) } elsif ($o < 255) { ($sl, $sh) = ((($o - 192) << 8) + ord(substr($sp, $q + 1, 1)) + 192, 2) } else { ($sl, $sh) = (unpack('N', substr($sp, $q + 1, 4)), 5) }
    last if $sl < 1;
    my $st = ord(substr($sp, $q + $sh, 1)) & 0x7f; my $sd = substr($sp, $q + $sh + 1, $sl - 1);
    $issuer = uc unpack('H*', substr($sd, 1)) if $st == 33 && !$issuer;
    $issuer = uc unpack('H*', $sd) if $st == 16 && !$issuer;
    $q += $sh + $sl } }
my ($fpr) = grep { $issuer && substr($_, -length $issuer) eq $issuer } keys %KEYS;
# not a pinned key: a bad signature, never NO_PUBKEY, which tlmgr accepts with a note
done(1, "[GNUPG:] BADSIG " . ($issuer || '0') . " not a TeX Live key\n") unless $fpr;
# what was signed: the file (a text signature: with CRLF line ends), then the hashed part and its trailer
my $data = slurp($dataf); $data =~ s/\r?\n/\r\n/g if $type == 1;
my $d = Digest::SHA->new($HASH{$ha}); $d->add($data, $hashed, "\x04\xff", pack('N', length $hashed)); my $digest = $d->digest;
done(1, "[GNUPG:] BADSIG $fpr\n") unless substr($digest, 0, 2) eq $left16;
# RSA (PKCS #1 v1.5): s^e mod n must be 00 01 FF..FF 00, the hash's DigestInfo, the hash
my $n = Math::BigInt->new('0x' . $KEYS{$fpr}); my $k = int((length($KEYS{$fpr}) + 1) / 2);
my $m = Math::BigInt->new('0x' . (unpack('H*', $s) || '0'))->bmodpow(65537, $n)->as_hex; $m =~ s/^0x//;
my $want = '0001' . ('ff' x ($k - 3 - length($DI{$ha}) / 2 - length($digest))) . '00' . $DI{$ha} . unpack('H*', $digest);
done(1, "[GNUPG:] BADSIG $fpr\n") unless lc(('0' x (2 * $k - length $m)) . $m) eq $want;
done(0, "[GNUPG:] GOODSIG $fpr TeX Live Distribution\n[GNUPG:] VALIDSIG $fpr\n");
`.replace('__KEYS__', KEYS.map((k) => `'${k.fpr}' => '${k.n}'`).join(', '))

// Writes the verifier into the managed TeX tree (the same trust as tlmgr itself, which lives there) and returns what
// tlmgr's environment needs to use it. On Windows tlmgr looks TL_GNUPG up on PATH, so a .bat runs it with TeX Live's
// own Perl; elsewhere TL_GNUPG is the command line itself.
export function verifierEnv(root: string, path: string): NodeJS.ProcessEnv {
  const dir = join(root, 'tlpkg', 'quillpass')
  const put = (name: string, text: string): string => {
    const f = join(dir, name)
    if (!existsSync(f) || readFileSync(f, 'utf8') !== text) { mkdirSync(dir, { recursive: true }); writeFileSync(f, text) }
    return f
  }
  const pl = put('qp-gpg.pl', VERIFIER)
  if (process.platform !== 'win32') return { TL_GNUPG: `perl "${pl}"`, PATH: path }
  put('qp-gpg.bat', '@"%~dp0..\\tlperl\\bin\\perl.exe" "%~dp0qp-gpg.pl" %*\r\n@exit /b %ERRORLEVEL%\r\n')
  return { TL_GNUPG: 'qp-gpg', PATH: `${dir};${path}` }
}
