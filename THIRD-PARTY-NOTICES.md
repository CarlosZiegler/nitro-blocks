# Third-party notices

Nitro Blocks is released under the [MIT License](LICENSE). Some files follow or contain work by others under their own licences, listed here. Where a component ships on its own (an npm package or a registry item), its notice ships next to it as well.

| Work | Licence | Used in | Notice next to the code |
| --- | --- | --- | --- |
| [Liveline](https://github.com/benjitaylor/liveline) by Benji Taylor | MIT | LiveLine: `packages/nitro-blocks/src/components/live-line/`, `packages/nitro-blocks/cpp/chart/ChartLive.*`, the `live-line` registry item (`apps/site/public/r/live-line.json`) | [`LICENSE.liveline`](packages/nitro-blocks/src/components/live-line/LICENSE.liveline), also in every file header of the registry item |
| [visx](https://github.com/airbnb/visx/tree/v4.0.0) (`@visx/grid` 4.0.0) | MIT | `apps/nitro-cloud/src/components/charts/grid-lines.tsx` | [`LICENSE-visx`](apps/nitro-cloud/src/components/charts/LICENSE-visx) |
| [diagram-design](https://github.com/cathrynlavery/diagram-design) by Cathryn Lavery | MIT | Infrastructure figure skin: `apps/site/scripts/infra-diagrams.ts`, `apps/site/scripts/infra-diagrams.style-guide.md`, `apps/site/src/styles/infra-diagrams.css` | This file |
| [Bklit UI](https://github.com/bklit/bklit-ui) by uixmat | MIT | `apps/nitro-cloud/src/components/charts/` | [`LICENSE-bklit-ui`](apps/nitro-cloud/src/components/charts/LICENSE-bklit-ui) |
| [ReUI](https://github.com/keenthemes/reui) by Keenthemes | MIT | `apps/nitro-cloud/src/components/reui/` | [`LICENSE-reui`](apps/nitro-cloud/src/components/reui/LICENSE-reui) |
| NitroUI glass module by Margelo | MIT | Native package layout of `packages/nitro-blocks` | [`LICENSE.nitro-ui-glass`](packages/nitro-blocks/LICENSE.nitro-ui-glass) |
| [NitroUI](https://github.com/margelo/nitro-ui) by Margelo ([licence](https://github.com/margelo/nitro-ui/blob/main/LICENSE)): `nitro-ui-bundler`, `nitro-ui-renderer`, `nitro-ui-runtime` and `nitro-ui-glass` 0.6.1 | MIT | Patches applied to those packages at install: `patches/nitro-ui-bundler@0.6.1.patch`, `patches/nitro-ui-renderer@0.6.1.patch`, `patches/nitro-ui-runtime@0.6.1.patch`, `patches/nitro-ui-glass@0.6.1.patch` (listed in `pnpm-workspace.yaml`). They modify Margelo's code and stay under its licence. | [This file](#nitroui-by-margelo) |
| [Emil Kowalski's skills](https://github.com/emilkowalski/skills) | MIT | `.agents/skills/`, `apps/site/.agents/skills/` | [`LICENSE.emil-kowalski`](.agents/skills/LICENSE.emil-kowalski) |

Images, the logo, the app icon and the example photos are covered in [ASSETS.md](ASSETS.md).

## Liveline

MIT License

Copyright (c) 2025-2026 Benji Taylor

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## visx

MIT License

Copyright (c) 2017-2018 Harrison Shoff

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## diagram-design

MIT License

Copyright (c) 2025 Cathryn Lavery

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## NitroUI by Margelo

Applies to the patches in `patches/` and to the parts of `packages/nitro-blocks` derived from the NitroUI glass module. Source: https://github.com/margelo/nitro-ui/blob/main/LICENSE

MIT License

Copyright (c) 2026 Margelo

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies
of the Software, and to permit persons to whom the Software is furnished to do
so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
