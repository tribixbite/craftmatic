# TODO(stud-groups) impact on the favourites (first-pick source), measured at 82bf1f98

A part counts when its geometry places top studs through a stud-group primitive (`stug-*`, `stug2-*`, ...), which the
part geometry provider recorded as `groupStuds` and the compiler never drew. "Missing studs" = group studs x placements
(before exposure culling: the compiler emits only exposed studs). "Drawn studs" = the plain `stud.dat` studs placed.

| set | name | placements | with group | distinct parts | with group | missing studs | drawn studs | top parts (id x placements x studs) |
|---|---|---:|---:|---:|---:|---:|---:|---|
| 21065 | Sagrada Família | 12076 | 1580 | 249 | 45 | 6230 | 16828 | 15208 x544 x2, 67329 x76 x10, 78329 x91 x5, 3941 x104 x4, 80796 x35 x10 |
| 11377 | The Lord of the Rings: Minas Tirith | 8367 | 1182 | 482 | 91 | 5656 | 17674 | 3010 x156 x4, 91988 x17 x28, 93888 x23 x16, 3623 x119 x3, 99207 x54 x6 |
| 76269 | Avengers Tower | 5485 | 1039 | 437 | 79 | 4328 | 7577 | 92438 x5 x128, 60593 x269 x2, 22885 x78 x6, 91988 x8 x28, 3958 x6 x36 |
| 11388 | Venetian Neighborhood | 5770 | 710 | 468 | 75 | 3647 | 12281 | 92438 x6 x128, 3010 x93 x4, 3623 x74 x3, 77844 x43 x5, 3008 x25 x8 |
| 10303 | Loop Coaster | 3808 | 450 | 344 | 52 | 3598 | 10704 | 92438 x12 x128, 3941 x126 x4, 39789 x59 x8, 99207 x18 x6, 3958 x3 x36 |
| 10316 | Lord of the Rings: Rivendell | 6273 | 609 | 416 | 65 | 3226 | 12148 | 92438 x3 x128, 3010 x65 x4, 99207 x33 x6, 91988 x7 x28, 3007 x10 x16 |
| 60380 | Downtown | 2086 | 271 | 344 | 53 | 2912 | 3570 | 2629 x7 x128, 92438 x4 x128, 2628 x5 x64, 3008 x11 x8, 3941 x22 x4 |
| 71043 | Hogwarts Castle | 5967 | 547 | 309 | 44 | 2811 | 14975 | 99207 x56 x6, 22888 x14 x18, 3623 x64 x3, 23996 x6 x30, 3008 x21 x8 |
| 71040 | Disney Castle | 4070 | 369 | 327 | 48 | 2546 | 9378 | 89523 x4 x68, 22888 x15 x18, 92438 x2 x128, 11213 x7 x24, 92584 x4 x40 |
| 75397 | Jabba's Sail Barge | 4189 | 529 | 358 | 52 | 2519 | 10822 | 91988 x17 x28, 99207 x55 x6, 93274 x31 x8, 11215 x14 x10, 3623 x44 x3 |
| 76417 | Gringotts Wizarding Bank – Collectors' Edition | 4882 | 652 | 410 | 63 | 2516 | 10910 | 22885 x41 x6, 11211 x98 x2, 3623 x59 x3, 3008 x17 x8, 3010 x33 x4 |
| 10365 | Captain Jack Sparrow's Pirate Ship | 2901 | 378 | 349 | 67 | 2401 | 5710 | 95227 x5 x88, 91988 x12 x28, 93888 x15 x16, 3010 x35 x4, 64651 x1 x92 |
| 10326 | Natural History Museum | 4061 | 477 | 334 | 42 | 2236 | 8710 | 11212 x30 x9, 3958 x7 x36, 3010 x59 x4, 77844 x35 x5, 91988 x6 x28 |
| 77092 | Great Deku Tree 2-in-1 | 2500 | 271 | 313 | 53 | 1869 | 4968 | 92438 x5 x128, 3623 x37 x3, 99207 x17 x6, 3008 x12 x8, 3941 x21 x4 |
| 42639 | Andrea's Modern Mansion | 2294 | 342 | 334 | 55 | 1791 | 4079 | 92438 x3 x128, 3010 x41 x4, 80031 x1 x90, 3941 x21 x4, 3065 x38 x2 |
| 910032 | Parisian Street | 3569 | 423 | 261 | 34 | 1712 | 6730 | 3958 x6 x36, 3010 x35 x4, 91988 x5 x28, 3008 x16 x8, 60593 x59 x2 |
| 76286 | The Milano Spaceship | 2135 | 397 | 258 | 55 | 1696 | 5383 | 3623 x40 x3, 99207 x19 x6, 30503 x12 x9, 11212 x12 x9, 78329 x14 x5 |
| 21063 | Neuschwanstein Castle | 3245 | 522 | 206 | 40 | 1682 | 5632 | 3023b x193 x2, 3623 x62 x3, 11212 x15 x9, 78329 x25 x5, 18838 x12 x8 |
| 910049 | Adventure in Transylvania | 4234 | 388 | 465 | 52 | 1658 | 9811 | 3623 x53 x3, 3958 x4 x36, 3010 x35 x4, 3007 x7 x16, 11212 x9 x9 |
| 80049 | Dragon of the East Palace | 2397 | 366 | 370 | 67 | 1606 | 5067 | 99780 x37 x4, 3958 x3 x36, 22885 x18 x6, 32952 x37 x2, 3010 x18 x4 |
| 10261 | Roller Coaster | 4209 | 222 | 355 | 38 | 1577 | 8964 | 92438 x5 x128, 26021 x6 x16, 3958 x2 x36, 3623 x23 x3, 25061 x12 x4 |
| 41732 | Downtown Flower and Design Stores | 2028 | 231 | 272 | 42 | 1555 | 3694 | 92438 x4 x128, 3010 x27 x4, 22885 x17 x6, 3958 x2 x36, 3008 x8 x8 |
| 11371 | Shopping Street | 3477 | 446 | 334 | 44 | 1546 | 5782 | 3623 x78 x3, 3008 x26 x8, 3010 x44 x4, 77844 x23 x5, 73825 x51 x2 |
| 21061 | Notre-Dame de Paris | 4421 | 381 | 161 | 25 | 1523 | 7138 | 11212 x29 x9, 3958 x7 x36, 32952 x97 x2, 78329 x34 x5, 3623 x55 x3 |
| 910047 | Medieval Seaside Market | 2629 | 265 | 315 | 35 | 1396 | 6517 | 3958 x10 x36, 15533 x44 x4, 3010 x39 x4, 92438 x1 x128, 3007 x4 x16 |
| 11374 | Arcade Pinball Machine | 2256 | 357 | 269 | 43 | 1391 | 5618 | 3623 x66 x3, 77844 x33 x5, 22885 x18 x6, 3010 x27 x4, 99207 x14 x6 |
| 10354 | The Lord of the Rings: The Shire | 2050 | 237 | 341 | 59 | 1332 | 5048 | 3958 x4 x36, 11212 x14 x9, 3010 x24 x4, 93888 x6 x16, 74611 x2 x44 |
| 76457 | Hogsmeade Village – Collectors' Edition | 3308 | 345 | 336 | 48 | 1284 | 6672 | 3010 x32 x4, 60592 x56 x2, 91988 x4 x28, 11212 x12 x9, 78329 x14 x5 |
| 21318 | Tree House | 2991 | 280 | 267 | 34 | 1166 | 8734 | 91988 x7 x28, 28802 x28 x6, 3623 x46 x3, 22885 x21 x6, 44302a x36 x2 |
| 10341 | NASA Artemis Space Launch System | 3596 | 298 | 239 | 34 | 1116 | 8801 | 91988 x5 x28, 77845 x62 x2, 11212 x12 x9, 73111 x21 x4, 3941 x19 x4 |
| 76435 | Hogwarts Castle: The Great Hall | 1750 | 209 | 226 | 37 | 980 | 4177 | 93888 x11 x16, 91988 x6 x28, 60592 x43 x2, 3010 x20 x4, 18980 x6 x10 |
| 10337 | Lamborghini Countach 5000 Quattrovalvole | 1501 | 233 | 241 | 45 | 958 | 3364 | 3623 x38 x3, 11212 x10 x9, 93274 x10 x8, 99207 x12 x6, 3007 x4 x16 |
| 76419 | Hogwarts Castle and Grounds | 2663 | 257 | 231 | 36 | 923 | 5171 | 3623 x56 x3, 3958 x3 x36, 3941 x20 x4, 3010 x19 x4, 34103 x35 x2 |
| 42670 | Heartlake City Apartments and Stores | 2058 | 185 | 326 | 36 | 853 | 3882 | 3010 x42 x4, 92438 x1 x128, 3623 x21 x3, 11212 x7 x9, 22885 x9 x6 |
| 21360 | Willy Wonka & the Chocolate Factory | 2082 | 169 | 302 | 41 | 836 | 4226 | 91988 x7 x28, 18838 x8 x8, 3623 x16 x3, 22885 x8 x6, 3941 x9 x4 |
| 31141 | Main Street | 1496 | 238 | 236 | 32 | 827 | 3032 | 3010 x50 x4, 3623 x28 x3, 11213 x3 x24, 11211 x30 x2, 32952 x27 x2 |
| 60446 | Modular Galactic Spaceship | 732 | 92 | 178 | 28 | 568 | 1412 | 18980 x14 x10, 89523 x1 x68, 22889 x7 x8, 71752 x9 x4, 3958 x1 x36 |
| 41703 | Friendship Tree House | 1126 | 106 | 235 | 27 | 564 | 2617 | 92438 x1 x128, 22885 x14 x6, 3010 x16 x4, 3623 x16 x3, 60373 x4 x10 |
| 42652 | Friendship Tree House Hangout | 711 | 84 | 224 | 32 | 499 | 1406 | 80031 x2 x90, 32125 x8 x6, 99207 x7 x6, 22885 x5 x6, 3010 x5 x4 |
| 910004 | Winter Chalet | 2722 | 107 | 232 | 18 | 493 | 5518 | 3010 x39 x4, 92438 x1 x128, 3623 x35 x3, 11212 x2 x9, 2450 x4 x4 |
| 41395 | Friendship Bus | 789 | 78 | 185 | 27 | 488 | 2207 | 18980 x8 x10, 18671 x10 x6, 11215 x4 x10, 3958 x1 x36, 3010 x9 x4 |
| 11389 | Project Hail Mary | 832 | 79 | 194 | 21 | 417 | 670 | 73111 x16 x4, 48208 x4 x12, 2436b x8 x6, 48205 x4 x12, 11212 x4 x9 |
| 43267 | Princess Castle & Royal Pets | 798 | 93 | 195 | 27 | 339 | 1848 | 68568 x10 x4, 3010 x9 x4, 22888 x2 x18, 60592 x17 x2, 15254 x5 x6 |
| 42663 | Friendship Camper Van Adventure | 786 | 69 | 192 | 29 | 304 | 1691 | 3010 x15 x4, 3958 x1 x36, 78168 x2 x12, 11213 x1 x24, 99207 x3 x6 |
| 42172 | McLaren P1 | 4150 | 14 | 262 | 5 | 41 | 270 | 78329 x2 x5, 3623 x3 x3, 10247 x2 x4, 18677 x4 x2, 32064 x3 x2 |

Totals: 16577 of 145470 placements; 79616 missing studs against 291416 drawn.
