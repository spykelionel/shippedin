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

Empty. Milestone 2 needs three unseen images here.
