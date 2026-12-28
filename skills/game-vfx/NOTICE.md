# Notices

Parts of `scripts/vfx/` and `scripts/fx/` are ported from
[pixelfx](https://github.com/patch-gg/pixelfx) under the MIT License. Each ported
file names its source in its header.

- The painter, colour, random numbers, particles, the drag formula in
  `boilerplate/effect-math.ts` and the effects: Patch and
  Hugo Duprez. The particle recipes and the effect recipes adapt Sprite Fusion's
  open-source pixel art VFX (https://www.spritefusion.com/pixel-art-vfx),
  Copyright (c) 2026 Hugo Duprez, MIT License.
- `scripts/vfx/timeline.ts` takes hit stop, shake and cues from `src/core/act.js`,
  which adapts Hollow Crown (https://github.com/rehan-remade/hollow-crown),
  Copyright (c) 2026 rehan-remade, MIT License.

No art, fonts or other assets of those projects are included. The license text
below is pixelfx's `LICENSE`; the same terms apply to the rehan-remade copyright
above.

## MIT License

```
MIT License

Copyright (c) 2026 Patch
Copyright (c) 2026 Hugo Duprez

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
```
