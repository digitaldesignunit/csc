// <csc-dice-loader variant="tumble|corner|pair"> --- the round-5 loaders, drawn by cube5.mjs (bundled in front of this file).
// Attributes: variant (default tumble); t="ms" freezes the animation at that time (screenshots); paused stops it.
// CSS: --csc-petrol, --csc-teal, --csc-line (outline), --csc-shadow; size with --size or width.
let seq5 = 0
class CscDiceLoader extends HTMLElement {
  static observedAttributes = ['t', 'paused', 'variant']
  connectedCallback() {
    if (!this.shadowRoot) {
      this.root = this.attachShadow({ mode: 'open' })
      this.uid = 'csc5' + seq5++
      this.elapsed = 0
      if (!this.hasAttribute('role')) this.setAttribute('role', 'status')
      if (!this.hasAttribute('aria-label')) this.setAttribute('aria-label', 'Loading')
    }
    this.setup()
    this.reduce = matchMedia('(prefers-reduced-motion: reduce)')
    this.io = new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; this.sync() })
    this.io.observe(this)
    this.sync()
  }
  setup() {
    const v = this.getAttribute('variant')
    this.variant = v === 'corner' || v === 'pair' ? v : 'tumble'
    this.vb = this.variant === 'pair' ? PAIR.VB : viewBox(this.variant)
    this.root.innerHTML = `<style>:host{display:inline-block;width:var(--size,120px);aspect-ratio:${this.vb[2]}/${this.vb[3]}}
      svg{display:block;width:100%;height:100%;overflow:visible}</style><svg viewBox="${this.vb.join(' ')}" aria-hidden="true"></svg>`
    this.svg = this.root.querySelector('svg')
  }
  disconnectedCallback() { cancelAnimationFrame(this.raf); this.io?.disconnect() }
  attributeChangedCallback(name) { if (!this.svg) return; if (name === 'variant') this.setup(); this.sync() }
  draw(t) {
    this.svg.innerHTML = this.variant === 'pair' ? pairFrame(t, this.uid, this.vb) : cubeFrame(this.variant, t, this.uid, this.vb).svg
  }
  rest() { return this.variant === 'pair' ? PAIR.intro + PAIR.T - 1 : SEQ[this.variant].T - 1 }
  sync() {
    cancelAnimationFrame(this.raf)
    if (this.hasAttribute('t')) return this.draw(+this.getAttribute('t'))
    if (this.reduce.matches) { // no tumbling: the rest pose with a calm pulse
      this.draw(this.rest())
      this.svg.animate([{ opacity: 1 }, { opacity: 0.45 }, { opacity: 1 }], { duration: 1600, iterations: Infinity })
      return
    }
    if (this.hasAttribute('paused') || this.visible === false) return
    const start = performance.now() - this.elapsed
    const tick = (now) => { this.elapsed = now - start; this.draw(this.elapsed); this.raf = requestAnimationFrame(tick) }
    this.raf = requestAnimationFrame(tick)
  }
}
customElements.get('csc-dice-loader') || customElements.define('csc-dice-loader', CscDiceLoader)
