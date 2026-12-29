/**
 * @file js/character/animator.js
 * @description 5 关节程序化姿态引擎（待机/行走/奔跑/劳作/挥手/欢呼/手动5关节），
 *              驱动 Blockman 的 5 个刚体关节（head / armL / armR / legL / legR）。
 */
window.CharAnimator = (function () {
  'use strict';

  function evaluate(mode, time, manualJoints, phaseOffset) {
    var t = time + (phaseOffset || 0);
    var deg = Math.PI / 180;

    if (mode === 'pose') {
      return {
        bob: 0, rootPitch: 0,
        neckYaw: (manualJoints.neckYaw || 0) * deg,
        neckPitch: (manualJoints.neckPitch || 0) * deg,
        armLX: (manualJoints.leftArmX || 0) * deg,
        armLZ: (manualJoints.leftArmZ || 0) * deg,
        armRX: (manualJoints.rightArmX || 0) * deg,
        armRZ: (manualJoints.rightArmZ || 0) * deg,
        legLX: (manualJoints.leftLegX || 0) * deg,
        legRX: (manualJoints.rightLegX || 0) * deg
      };
    }

    if (mode === 'idle') {
      var b = Math.sin(t * 2.4);
      return {
        bob: b * 0.015, rootPitch: 0,
        neckYaw: Math.sin(t * 0.85) * 0.24,
        neckPitch: Math.sin(t * 1.2) * 0.05,
        armLX: Math.sin(t * 2.4) * 0.05, armLZ: -0.06 - b * 0.02,
        armRX: -Math.sin(t * 2.4) * 0.05, armRZ: 0.06 + b * 0.02,
        legLX: 0, legRX: 0
      };
    }

    if (mode === 'walk') {
      var w = t * 5.4, s = Math.sin(w);
      return {
        bob: Math.abs(s) * 0.045, rootPitch: 0.03,
        neckYaw: -s * 0.05, neckPitch: Math.sin(w * 2) * 0.04,
        armLX: s * 0.76, armLZ: -0.05,
        armRX: -s * 0.76, armRZ: 0.05,
        legLX: -s * 0.68, legRX: s * 0.68
      };
    }

    if (mode === 'run') {
      var w2 = t * 9.2, s2 = Math.sin(w2);
      return {
        bob: Math.abs(s2) * 0.09, rootPitch: 0.14,
        neckYaw: -s2 * 0.07, neckPitch: -0.08,
        armLX: s2 * 1.15, armLZ: -0.10,
        armRX: -s2 * 1.15, armRZ: 0.10,
        legLX: -s2 * 1.02, legRX: s2 * 1.02
      };
    }

    if (mode === 'work') {
      var st = Math.sin(t * 6.8);
      return {
        bob: Math.max(0, st) * 0.025, rootPitch: 0.08 + Math.max(0, -st) * 0.07,
        neckYaw: 0.08, neckPitch: 0.14,
        armLX: -0.45 - st * 0.15, armLZ: -0.12,
        armRX: -1.35 + st * 0.95, armRZ: 0.08,
        legLX: -0.18, legRX: 0.18
      };
    }

    if (mode === 'wave') {
      var wv = Math.sin(t * 7.5);
      return {
        bob: Math.sin(t * 3.2) * 0.02, rootPitch: 0,
        neckYaw: -0.08 + Math.sin(t * 2.0) * 0.09, neckPitch: -0.05,
        armLX: 0.08, armLZ: -0.08,
        armRX: -2.60, armRZ: 0.30 + wv * 0.28,
        legLX: 0, legRX: 0
      };
    }

    if (mode === 'cheer') {
      var hop = Math.abs(Math.sin(t * 6.0));
      return {
        bob: hop * 0.16, rootPitch: -0.03,
        neckYaw: 0, neckPitch: -0.14,
        armLX: -2.65 + Math.sin(t * 12) * 0.18, armLZ: -0.28,
        armRX: -2.65 - Math.sin(t * 12) * 0.18, armRZ: 0.28,
        legLX: -hop * 0.25, legRX: hop * 0.25
      };
    }

    return evaluate('idle', time, manualJoints, phaseOffset);
  }

  return { evaluate: evaluate };
})();
