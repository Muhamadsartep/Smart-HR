package com.alshahd.hr;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Register the SecurityPlugin so that runtime isMock() checks
        // during Clock-In / Clock-Out still work correctly.
        registerPlugin(SecurityPlugin.class);
        super.onCreate(savedInstanceState);
    }
}