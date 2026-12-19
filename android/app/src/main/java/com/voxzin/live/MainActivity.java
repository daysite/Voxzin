package com.voxzin.live;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(android.os.Bundle state) {
        registerPlugin(Radio.class);
        super.onCreate(state);
    }
}
