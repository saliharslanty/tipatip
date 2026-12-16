package tr.tipatip.oyun;

import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.view.View;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** WebView 140'tan eskiyse oyun saat ve gezinme çubuklarının altına uzanmaz; orada kalan şeritler tema rengini alır. */
@CapacitorPlugin(name = "Backdrop")
public class BackdropPlugin extends Plugin {

    private int[] colors;

    @PluginMethod
    public void set(PluginCall call) {
        try {
            colors = new int[] { Color.parseColor(call.getString("top", "")), Color.parseColor(call.getString("bottom", "")) };
            getActivity().runOnUiThread(() -> {
                apply();
                call.resolve();
            });
        } catch (IllegalArgumentException | StringIndexOutOfBoundsException e) {
            call.reject("Geçersiz renk");
        }
    }

    /** Telefon yan çevrilince Capacitor zemini sıfırlar; iki kez sıraya girilir ki bizimki ondan sonra çalışsın. */
    @Override
    protected void handleOnConfigurationChanged(Configuration newConfig) {
        super.handleOnConfigurationChanged(newConfig);
        View decor = getActivity().getWindow().getDecorView();
        decor.post(() -> decor.post(this::apply));
    }

    private void apply() {
        if (colors == null) return;
        getActivity().getWindow().setBackgroundDrawable(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, colors));
    }
}
