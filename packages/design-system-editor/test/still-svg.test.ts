import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { STILL_CSS, stillSvgText } from '../src/lib/still-svg.ts';

const svg = (inner: string): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${inner}</svg>`;
const style = `<style xmlns="http://www.w3.org/2000/svg">${STILL_CSS}</style>`;
const still = (inner: string): string => svg(`${style}${inner}`);

describe('still SVG pictures', () => {
  it('finishes CSS animations at once', () => {
    assert.equal(stillSvgText(svg('<rect/>')), still('<rect/>'));
  });

  it('holds an animation that keeps its end at that end', () => {
    const out = stillSvgText(svg('<circle r="4" opacity="0"><animate attributeName="opacity" from="0" to="1" dur="1s" fill="freeze"/></circle>'));
    assert.equal(out, still('<circle r="4" opacity="0"><animate attributeName="opacity" values="1" begin="0s" dur="0.001s" fill="freeze"/></circle>'));
  });

  it('drops an animation that never ends, so the picture shows as drawn', () => {
    const out = stillSvgText(svg('<g><animateTransform attributeName="transform" type="rotate" values="0 5 5;360 5 5" dur="1s" repeatCount="indefinite"/></g>'));
    assert.equal(out, still('<g></g>'));
  });

  it('drops an animation that ends and lets go', () => {
    assert.equal(stillSvgText(svg('<rect><animate attributeName="x" from="0" to="5" dur="2s"></animate></rect>')), still('<rect></rect>'));
  });

  it('keeps running a never-ending animation that its element would be hidden without', () => {
    const fading = '<circle r="4" opacity="0"><animate attributeName="opacity" values="0;1;0" dur="1s" repeatCount="indefinite"/></circle>';
    assert.equal(stillSvgText(svg(fading)), still(fading));
    const growing = '<circle><animate attributeName="r" values="0;4" dur="1s" repeatCount="indefinite"/></circle>';
    assert.equal(stillSvgText(svg(growing)), still(growing));
    const named = '<rect id="dot" width="2" height="2" style="visibility: hidden"/><animate href="#dot" attributeName="visibility" values="visible;hidden" dur="1s" repeatCount="indefinite"/>';
    assert.equal(stillSvgText(svg(named)), still(named));
    const scaled = '<rect width="2" height="2" transform="scale(0)"><animateTransform attributeName="transform" type="scale" values="0;1" dur="1s" repeatCount="indefinite"/></rect>';
    assert.equal(stillSvgText(svg(scaled)), still(scaled));
  });

  it('keeps the other never-ending motion of an element that keeps running, but not after a fade', () => {
    const grows = '<animate attributeName="r" values="0;4" dur="1s" repeatCount="indefinite"/>';
    const slides = '<animate attributeName="cx" values="0;9" dur="2s" repeatCount="indefinite"/>';
    assert.equal(stillSvgText(svg(`<circle>${grows}${slides}</circle>`)), still(`<circle>${grows}${slides}</circle>`));
    const fades = '<animate attributeName="opacity" values="0;1" dur="1s" repeatCount="indefinite"/>';
    assert.equal(stillSvgText(svg(`<circle r="4" opacity="0">${fades}${slides}</circle>`)), still(`<circle r="4" opacity="0">${fades}</circle>`));
  });

  it('holds a motion along a path at its end', () => {
    const out = stillSvgText(svg('<circle><animateMotion dur="1s" fill="freeze" keyPoints="0;0.5" keyTimes="0;1"><mpath href="#p"/></animateMotion></circle>'));
    assert.equal(out, still('<circle><animateMotion keyPoints="0.5;0.5" keyTimes="0;1" calcMode="linear" begin="0s" dur="0.001s" fill="freeze"><mpath href="#p"/></animateMotion></circle>'));
    assert.equal(stillSvgText(svg('<circle><animateMotion path="M0 0L9 9" dur="1s" repeatCount="indefinite"/></circle>')), still('<circle></circle>'));
  });

  it('keeps a set that holds its value', () => {
    assert.equal(stillSvgText(svg('<g><set attributeName="visibility" to="visible" begin="1s"/></g>')), still('<g><set attributeName="visibility" to="visible" begin="0s" fill="freeze"/></g>'));
    assert.equal(stillSvgText(svg('<g><set attributeName="visibility" to="hidden" begin="1s" dur="1s"/></g>')), still('<g></g>'));
  });

  it('drops an animation that waits for a click or a hover, which never comes to a picture', () => {
    assert.equal(stillSvgText(svg('<rect><set attributeName="fill" to="red" begin="mouseover"/></rect>')), still('<rect></rect>'));
    assert.equal(stillSvgText(svg('<rect><animate attributeName="x" to="5" dur="1s" begin="indefinite" fill="freeze"/></rect>')), still('<rect></rect>'));
    assert.equal(stillSvgText(svg('<rect opacity="0"><animate attributeName="opacity" values="0;1" dur="1s" begin="go.click" repeatCount="indefinite"/></rect>')), still('<rect opacity="0"></rect>'));
    // At a time, or after another animation, it does start.
    assert.match(stillSvgText(svg('<rect><set attributeName="fill" to="red" begin="1.5s"/></rect>')), /<set attributeName="fill" to="red" begin="0s" fill="freeze"\/>/);
    assert.match(stillSvgText(svg('<rect><animate attributeName="x" to="5" dur="1s" begin="intro.end + 0.5s" fill="freeze"/></rect>')), /values="5"/);
  });

  it('reads past comments and namespaced or quoted markup', () => {
    const out = stillSvgText('<?xml version="1.0"?><!-- <animate> --><svg:svg xmlns:svg="http://www.w3.org/2000/svg" data-note="a > b"><svg:rect><svg:animate attributeName="x" values="0;1" dur="1s" repeatCount="indefinite"/></svg:rect></svg:svg>');
    assert.equal(out, `<?xml version="1.0"?><!-- <animate> --><svg:svg xmlns:svg="http://www.w3.org/2000/svg" data-note="a > b">${style}<svg:rect></svg:rect></svg:svg>`);
  });

  it('leaves text that is not an SVG alone', () => {
    assert.equal(stillSvgText('not a picture'), 'not a picture');
  });
});
