package tr.tipatip.oyun;

import android.os.Bundle;
import android.webkit.WebSettings;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /** Telefonun yazı boyutu büyükse yazılar büyür ama oyun ekranından taşmaz. */
    private static final int MAX_TEXT_ZOOM = 115;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(BackdropPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        WebSettings settings = getBridge().getWebView().getSettings();
        settings.setTextZoom(Math.min(settings.getTextZoom(), MAX_TEXT_ZOOM));
    }
}
