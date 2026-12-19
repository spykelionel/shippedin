# Scanner images

Public firmware images used to build and measure the scanner. Images are not committed (`*.bin` is ignored).
Download each from its source and check the SHA-256 before use.

The scanner rules keep two sets apart. A tuning image may change a pattern. A test image may not: once a
pattern is changed after looking at a test image's result, that image moves to the tuning set and a new test
image is found.

## Tuning set

| Image | Source | SHA-256 check | Used for |
|---|---|---|---|
| OpenWrt 23.05.5, ath79 generic, TP-Link Archer C7 v2, squashfs sysupgrade (6,422,853 bytes) | https://downloads.openwrt.org/releases/23.05.5/targets/ath79/generic/openwrt-23.05.5-ath79-generic-tplink_archer-c7-v2-squashfs-sysupgrade.bin | Matches the release's `sha256sums` file | First end to end run, 19 December 2026. Showed the `iw` defect, so the `iw` detector was removed |

### Result on 19 December 2026, scanner 0.2.0 before the iw fix

Checked against the image's own package list (answer key only, never read by the scanner).

| Component | Scanner | Package list | Correct |
|---|---|---|---|
| linux kernel | 5.15.167 | 5.15.167 | Yes |
| busybox | 1.36.1 | 1.36.1 | Yes |
| musl | 1.2.4 | not listed as a package | Not checked |
| dropbear | 2022.82 | 2022.82 | Yes |
| dnsmasq | 2.90 | 2.90 | Yes |
| ppp | 2.4.9 | 2.4.9 (git 2021-01-04) | Yes |
| iw | 0.8 | 5.19 | **No, wrong version** |
| nftables | 1.0.8 | 1.0.8 (nftables-json) | Yes |
| jansson | 2.14 | not listed under that name | Not checked |

## Test set

Chosen and locked on 19 December 2026, before any Milestone 2 detector was written. The scanner was not
run on them before this entry. They are measured once per scanner version with `scanner/evaluate.py`.

| ID | Image | Source | SHA-256 (matches the release's `sha256sums`) |
|---|---|---|---|
| T1 | OpenWrt 19.07.0, ramips mt7621, Xiaomi Mi Router 3G, squashfs sysupgrade (4,526,355 bytes). MIPS, January 2020 | https://downloads.openwrt.org/releases/19.07.0/targets/ramips/mt7621/openwrt-19.07.0-ramips-mt7621-xiaomi_mir3g-squashfs-sysupgrade.bin | `11f12e1ecbabf4c14c3f3bfb3eabbea7509e928e701bcaf002e9f292710ccd24` |
| T2 | OpenWrt 21.02.3, ipq40xx generic, GL.iNet GL-B1300, squashfs sysupgrade (7,340,332 bytes). ARM, 2022 | https://downloads.openwrt.org/releases/21.02.3/targets/ipq40xx/generic/openwrt-21.02.3-ipq40xx-generic-glinet_gl-b1300-squashfs-sysupgrade.bin | `56e106a863117a3f46a53512123f597549c74258f27f4b0e0ff64474b6a9f816` |
| T3 | OpenWrt 24.10.0, ramips mt7621, Ubiquiti EdgeRouter X, squashfs sysupgrade (6,052,780 bytes). MIPS, wired only, 2025 | https://downloads.openwrt.org/releases/24.10.0/targets/ramips/mt7621/openwrt-24.10.0-ramips-mt7621-ubnt_edgerouter-x-squashfs-sysupgrade.bin | `b2fb06ddac5b5777d23adac980113696cd047c61ea8423bb8fb2ec11e111c610` |

Answer key: each image's own `/usr/lib/opkg/status`, read only by `evaluate.py`. Recall counts the
tracked components that the package list names. A component found but not named there is listed as
"not in package list" and is not counted either way.

### Result on 19 December 2026, scanner 0.3.0 (32 tracked components)

Measured once with `python scanner/evaluate.py <T1> <T2> <T3>`. No detector was changed after this run.

| Image | Present in package list | Correct | Wrong | Missed | Recall |
|---|---|---|---|---|---|
| T1 | 10 | 9 | 0 | 1: json-c 0.12.1 | 90% |
| T2 | 10 | 10 | 0 | 0 | 100% |
| T3 | 11 | 10 | 0 | 1: json-c 0.18 | 91% |
| All | 31 | 29 | 0 | 2 | 94% |

Correct on every image where present: linux kernel, busybox, musl, dropbear, dnsmasq, ppp, mtd-utils.
Also correct: iptables and lua (T1, T2), mbedtls, nftables and jansson (T3), json-c 0.15 (T2).

Limits of this measurement:
- All three are default OpenWrt builds, so only 13 of the 32 tracked components appear in them. The
  components added in 0.3.0 (curl, expat, ncurses, lighttpd, nginx, libpcap, pcre2, openssh,
  strongswan, util-linux) were checked only on tuning packages, not on a test image.
- No commercial firmware has been measured yet.
- Fixing the json-c misses means moving T1 and T3 to the tuning set and finding two new test images.

### Tuning packages for 0.3.0

Individual OpenWrt packages, from releases and processors outside the test set, each checked by
running `scanner.identify` on its files and comparing with the package's own version. All 22 tracked
ones correct.

| Release and processor | Packages |
|---|---|
| OpenWrt 22.03.7, aarch64_cortex-a53 (https://downloads.openwrt.org/releases/22.03.7/packages/aarch64_cortex-a53/) | libcurl4 8.6.0, libexpat 2.5.0, libncurses6 6.3, lighttpd 1.4.76, nginx-ssl 1.21.3, libpcap1 1.10.1, libpcre2 10.37, openssh-server 9.8p1, strongswan-charon 5.9.5, libblkid1 2.37.4, libmbedtls12 2.28.8, libjson-c5 0.15 |
| OpenWrt 18.06.9, mips_24kc (https://downloads.openwrt.org/releases/18.06.9/packages/mips_24kc/) | libexpat 2.2.9, libncurses 6.1, lighttpd 1.4.48, nginx 1.12.2, libpcap 1.9.1, libpcre2 10.30, openssh-server 7.7p1, strongswan-charon 5.6.3, libmbedtls 2.16.8, libopenssl 1.0.2u |

The tuning image (OpenWrt 23.05.5, Archer C7 v2) with scanner 0.3.0: 10 present, 10 correct, 0 wrong.
