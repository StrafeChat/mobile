package com.google.firebase.messaging;

import android.os.Parcel;
import android.os.Parcelable;

/** Compile-time stand-in (foss-stubs/README.md). */
public final class RemoteMessage implements Parcelable {
  public static final int PRIORITY_UNKNOWN = 0;
  public static final int PRIORITY_HIGH = 1;
  public static final int PRIORITY_NORMAL = 2;

  public static final Creator<RemoteMessage> CREATOR = new Creator<RemoteMessage>() {
    @Override
    public RemoteMessage createFromParcel(Parcel in) {
      throw new UnsupportedOperationException("Not in the foss build of Strafe");
    }

    @Override
    public RemoteMessage[] newArray(int size) {
      return new RemoteMessage[size];
    }
  };

  private RemoteMessage() {}

  public String getCollapseKey() {
    throw new UnsupportedOperationException("Not in the foss build of Strafe");
  }

  public java.util.Map<String, String> getData() {
    throw new UnsupportedOperationException("Not in the foss build of Strafe");
  }

  public String getFrom() {
    throw new UnsupportedOperationException("Not in the foss build of Strafe");
  }

  public String getMessageId() {
    throw new UnsupportedOperationException("Not in the foss build of Strafe");
  }

  public String getMessageType() {
    throw new UnsupportedOperationException("Not in the foss build of Strafe");
  }

  public Notification getNotification() {
    throw new UnsupportedOperationException("Not in the foss build of Strafe");
  }

  public int getOriginalPriority() {
    throw new UnsupportedOperationException("Not in the foss build of Strafe");
  }

  public int getPriority() {
    throw new UnsupportedOperationException("Not in the foss build of Strafe");
  }

  public long getSentTime() {
    throw new UnsupportedOperationException("Not in the foss build of Strafe");
  }

  public String getTo() {
    throw new UnsupportedOperationException("Not in the foss build of Strafe");
  }

  public int getTtl() {
    throw new UnsupportedOperationException("Not in the foss build of Strafe");
  }

  @Override
  public int describeContents() {
    return 0;
  }

  @Override
  public void writeToParcel(Parcel dest, int flags) {
    throw new UnsupportedOperationException("Not in the foss build of Strafe");
  }

  public static class Notification {
    private Notification() {}

    public String getBody() {
      throw new UnsupportedOperationException("Not in the foss build of Strafe");
    }

    public String[] getBodyLocalizationArgs() {
      throw new UnsupportedOperationException("Not in the foss build of Strafe");
    }

    public String getBodyLocalizationKey() {
      throw new UnsupportedOperationException("Not in the foss build of Strafe");
    }

    public String getChannelId() {
      throw new UnsupportedOperationException("Not in the foss build of Strafe");
    }

    public String getClickAction() {
      throw new UnsupportedOperationException("Not in the foss build of Strafe");
    }

    public String getColor() {
      throw new UnsupportedOperationException("Not in the foss build of Strafe");
    }

    public boolean getDefaultLightSettings() {
      throw new UnsupportedOperationException("Not in the foss build of Strafe");
    }

    public boolean getDefaultSound() {
      throw new UnsupportedOperationException("Not in the foss build of Strafe");
    }

    public boolean getDefaultVibrateSettings() {
      throw new UnsupportedOperationException("Not in the foss build of Strafe");
    }

    public Long getEventTime() {
      throw new UnsupportedOperationException("Not in the foss build of Strafe");
    }

    public String getIcon() {
      throw new UnsupportedOperationException("Not in the foss build of Strafe");
    }

    public android.net.Uri getImageUrl() {
      throw new UnsupportedOperationException("Not in the foss build of Strafe");
    }

    public int[] getLightSettings() {
      throw new UnsupportedOperationException("Not in the foss build of Strafe");
    }

    public android.net.Uri getLink() {
      throw new UnsupportedOperationException("Not in the foss build of Strafe");
    }

    public boolean getLocalOnly() {
      throw new UnsupportedOperationException("Not in the foss build of Strafe");
    }

    public Integer getNotificationCount() {
      throw new UnsupportedOperationException("Not in the foss build of Strafe");
    }

    public Integer getNotificationPriority() {
      throw new UnsupportedOperationException("Not in the foss build of Strafe");
    }

    public String getSound() {
      throw new UnsupportedOperationException("Not in the foss build of Strafe");
    }

    public boolean getSticky() {
      throw new UnsupportedOperationException("Not in the foss build of Strafe");
    }

    public String getTag() {
      throw new UnsupportedOperationException("Not in the foss build of Strafe");
    }

    public String getTicker() {
      throw new UnsupportedOperationException("Not in the foss build of Strafe");
    }

    public String getTitle() {
      throw new UnsupportedOperationException("Not in the foss build of Strafe");
    }

    public String[] getTitleLocalizationArgs() {
      throw new UnsupportedOperationException("Not in the foss build of Strafe");
    }

    public String getTitleLocalizationKey() {
      throw new UnsupportedOperationException("Not in the foss build of Strafe");
    }

    public long[] getVibrateTimings() {
      throw new UnsupportedOperationException("Not in the foss build of Strafe");
    }

    public Integer getVisibility() {
      throw new UnsupportedOperationException("Not in the foss build of Strafe");
    }
  }
}
