# FID-07 before/after (packs built one at a time, CRAFTMATIC_LDRAW_MIRROR=off, --no-faces)

| pack | cuboids before -> after | stud cuboids | pack bytes | share of 480k | coarsened placements | stud facets (entities) | studs omitted | substituted / unresolved / aabb | budget warnings |
|---|---|---|---|---|---|---|---|---|---|
| 11377-the-lord-of-the-rings-minas-tirith | 54977 -> 52892 (-2085) | 11132 -> 10957 | 1746026 -> 1731217 | 0.115 -> 0.11 | 3265 -> 3382 | 4:9 -> 3:1 4:13 | 0 -> 0 | 0 / 0 / 0 -> 0 / 0 / 0 | 2 -> 2 |
| 21065-sagrada-familia | 43964 -> 42787 (-1177) | 9860 -> 10904 | 1459896 -> 1458160 | 0.092 -> 0.089 | 7599 -> 7782 | 4:1 -> 3:1 4:2 | 0 -> 0 | 0 / 0 / 0 -> 0 / 0 / 0 | 1 -> 1 |
| 60380-downtown | 51370 -> 56518 (+5148) | 5128 -> 10276 | 1347058 -> 1375802 | 0.107 -> 0.118 | 0 -> 0 | 4:18 -> 4:19 | 0 -> 0 | 0 / 0 / 0 -> 0 / 0 / 0 | 3 -> 3 |
| 76269-avengers-tower | 66783 -> 66616 (-167) | 3800 -> 7040 | 1821125 -> 1812897 | 0.139 -> 0.139 | 1220 -> 1295 | 4:20 -> 4:20 | 0 -> 0 | 3 / 3 / 3 -> 3 / 3 / 3 | 2 -> 2 |

- thelordofthe_11377_shell: facets 4 -> 3, studs omitted 0 -> 0, coarsened placements 3265 -> 3382, cuboids 47519 -> 45354 (budget 36864), fidelity 0.9461 -> 0.9445
- 11377-the-lord-of-the-rings-minas-tirith heaviest parts: before 20482@2=1222, 4070@4=738, 92946@2=710, 85984@2=708; after 4070@4=738, 92946@2=710, 85984@2=708, 3062b@4=648
- sagradafam_21065_shell: facets 4 -> 3, studs omitted 0 -> 0, coarsened placements 7599 -> 7782, cuboids 43916 -> 42707 (budget 36864), fidelity 0.906 -> 0.9034
- 21065-sagrada-familia heaviest parts: before 2412b@2=3731, 15712@2=1397, 20482@4=1098, 4070@4=1089; after 2412b@2=3731, 20482@4=1098, 4070@4=1089, 4596@8=1078
- 60380-downtown heaviest parts: before 32607@2=3016, 3941@2=2090, 65473@2=1016, 64448@2=856; after 32607@2=3016, 3941@2=2090, 65473@2=1016, 64448@2=856
- avengers_76269_shell: facets 4 -> 4, studs omitted 0 -> 0, coarsened placements 1220 -> 1295, cuboids 46688 -> 46405 (budget 42772), fidelity 0.9497 -> 0.948
- 76269-avengers-tower heaviest parts: before 60593@2=5649, 15068@2=3380, 92220@4=1856, 2588@4=1512; after 60593@2=5649, 15068@2=3380, 92220@4=1856, 2588@4=1512
