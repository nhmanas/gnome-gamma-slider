// SPDX-License-Identifier: GPL-2.0-or-later
// Gamma Slider — a display gamma slider for GNOME Shell Quick Settings.

import GObject from 'gi://GObject';
import GLib from 'gi://GLib';
import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {QuickSlider, SystemIndicator} from 'resource:///org/gnome/shell/ui/quickSettings.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const GAMMA_MIN = 0.5;
const GAMMA_MAX = 2.0;
const GAMMA_DEFAULT = 1.0;

// While dragging, the slider sticks to multiples of SNAP_STEP when it gets
// within SNAP_TOLERANCE of one. Values in between are still reachable.
const SNAP_STEP = 0.25;
const SNAP_TOLERANCE = 0.05;

const SAVE_DELAY_MS = 300;
const ICON_NAME = 'preferences-color-symbolic';
const EFFECT_NAME = 'gamma-slider';

// The slider is logarithmic so that 1.0 sits in the middle and the
// brightening and darkening halves feel symmetric.
const sliderToGamma = v => GAMMA_MIN * Math.pow(GAMMA_MAX / GAMMA_MIN, v);
const gammaToSlider = g => Math.log(g / GAMMA_MIN) / Math.log(GAMMA_MAX / GAMMA_MIN);
const clampGamma = g => Math.min(GAMMA_MAX, Math.max(GAMMA_MIN, g));
const isDefault = g => Math.abs(g - GAMMA_DEFAULT) < 0.005;

function snap(g) {
    const nearest = Math.round(g / SNAP_STEP) * SNAP_STEP;
    return Math.abs(g - nearest) <= SNAP_TOLERANCE ? nearest : g;
}

const GammaEffect = GObject.registerClass(
class GammaEffect extends Clutter.ShaderEffect {
    vfunc_get_static_snippet() {
        return Cogl.Snippet.new(Cogl.SnippetHook.FRAGMENT,
            'uniform float gamma_inv;\n',
            'cogl_color_out.rgb = pow(max(cogl_color_out.rgb, vec3(0.0)), vec3(gamma_inv));\n');
    }

    setGamma(gamma) {
        this.set_uniform_float('gamma_inv', 1, [1.0 / gamma]);
        this.queue_repaint();
    }
});

// Adds the shader to the whole UI only while gamma differs from 1.0,
// so there is no rendering cost at the default value.
class ScreenGamma {
    constructor() {
        this._effect = null;
    }

    apply(gamma) {
        if (isDefault(gamma)) {
            this.reset();
            return;
        }
        if (!this._effect) {
            this._effect = new GammaEffect();
            Main.uiGroup.add_effect_with_name(EFFECT_NAME, this._effect);
        }
        this._effect.setGamma(gamma);
    }

    reset() {
        if (!this._effect)
            return;
        Main.uiGroup.remove_effect(this._effect);
        this._effect = null;
    }
}

const GammaSlider = GObject.registerClass(
class GammaSlider extends QuickSlider {
    _init(settings) {
        super._init({
            iconName: ICON_NAME,
            iconReactive: true,
            iconLabel: 'Reset gamma',
            menuEnabled: true,
            menuButtonAccessibleName: 'Open gamma menu',
        });

        this._settings = settings;
        this._screen = new ScreenGamma();
        this._dragging = false;
        this._saveId = 0;

        this.slider.accessible_name = 'Gamma';

        this.menu.addAction('Reset to Default', () => this._setGamma(GAMMA_DEFAULT));

        this.slider.connectObject(
            'notify::value', () => this._onSliderChanged(),
            'drag-begin', () => {
                this._dragging = true;
            },
            'drag-end', () => {
                this._dragging = false;
            },
            this);
        this.connect('icon-clicked', () => this._setGamma(GAMMA_DEFAULT));

        this._settings.connectObject('changed::gamma', () => {
            if (!this._saving)
                this._setGamma(this._settings.get_double('gamma'), false);
        }, this);

        this._setGamma(this._settings.get_double('gamma'), false);
    }

    _onSliderChanged() {
        if (this._updatingSlider)
            return;

        let gamma = clampGamma(sliderToGamma(this.slider.value));
        // Snap only on pointer drags: keyboard and scroll steps are smaller
        // than the snap window and would otherwise never leave a snap point.
        if (this._dragging)
            gamma = snap(gamma);

        this._setGamma(gamma);
    }

    _setGamma(gamma, save = true) {
        gamma = clampGamma(gamma);
        this._gamma = gamma;
        this._screen.apply(gamma);

        this._updatingSlider = true;
        this.slider.value = gammaToSlider(gamma);
        this._updatingSlider = false;

        this.menu.setHeader(ICON_NAME, 'Gamma', gamma.toFixed(2));

        if (save)
            this._queueSave();
    }

    _queueSave() {
        if (this._saveId)
            GLib.source_remove(this._saveId);
        this._saveId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, SAVE_DELAY_MS, () => {
            this._saveId = 0;
            this._saving = true;
            this._settings.set_double('gamma', this._gamma);
            this._saving = false;
            return GLib.SOURCE_REMOVE;
        });
    }

    destroy() {
        if (this._saveId) {
            GLib.source_remove(this._saveId);
            this._saveId = 0;
            this._settings.set_double('gamma', this._gamma);
        }
        this._settings.disconnectObject(this);
        this._screen.reset();
        super.destroy();
    }
});

const GammaIndicator = GObject.registerClass(
class GammaIndicator extends SystemIndicator {
    _init(settings) {
        super._init();
        this.slider = new GammaSlider(settings);
        this.quickSettingsItems.push(this.slider);
    }

    destroy() {
        this.quickSettingsItems.forEach(item => item.destroy());
        super.destroy();
    }
});

export default class GammaSliderExtension extends Extension {
    enable() {
        this._indicator = new GammaIndicator(this.getSettings());
        Main.panel.statusArea.quickSettings.addExternalIndicator(this._indicator, 2);
        this._placeAttempts = 0;
        this._placeBelowBrightness();

        Main.sessionMode.connectObject('updated', () => this._syncLocked(), this);
        this._syncLocked();
    }

    // The extension stays enabled in the "unlock-dialog" session mode so the
    // gamma correction keeps being applied while the screen is locked.
    // Otherwise the screen would jump back to gamma 1.0 on every lock and
    // flash again on unlock. Only the shader stays active there; the slider
    // itself is hidden on the lock screen (see _syncLocked).
    disable() {
        Main.sessionMode.disconnectObject(this);
        if (this._placeId) {
            GLib.source_remove(this._placeId);
            this._placeId = 0;
        }
        this._indicator?.destroy();
        this._indicator = null;
    }

    _syncLocked() {
        if (this._indicator)
            this._indicator.slider.visible = !Main.sessionMode.isLocked;
    }

    // External items are appended near the bottom of Quick Settings. Move
    // ours right below the built-in brightness slider. Built-in indicators
    // load asynchronously at startup, so retry for a few seconds.
    _placeBelowBrightness() {
        const slider = this._indicator?.slider;
        if (!slider)
            return;

        const brightness = Main.panel.statusArea.quickSettings
            ._brightness?.quickSettingsItems?.[0];
        if (brightness && brightness.get_parent() === slider.get_parent()) {
            slider.get_parent().set_child_above_sibling(slider, brightness);
            return;
        }

        if (this._placeAttempts++ >= 10)
            return;
        this._placeId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 500, () => {
            this._placeId = 0;
            this._placeBelowBrightness();
            return GLib.SOURCE_REMOVE;
        });
    }
}
