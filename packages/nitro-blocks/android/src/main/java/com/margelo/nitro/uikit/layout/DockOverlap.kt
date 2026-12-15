package com.margelo.nitro.uikit

/** One density-independent pixel of slop, matching `contentOccludes`. */
internal fun dockOccluded(contentBottom: Float, barTop: Float, slop: Float): Boolean =
  contentBottom > barTop + slop

/**
 * `android.widget.ScrollView` does not implement `ScrollingView`. Its child height plus padding
 * is the vertical range, and `scrollY` is the offset.
 */
internal fun frameworkScrollRange(childHeight: Int, paddingTop: Int, paddingBottom: Int): Int =
  childHeight + paddingTop + paddingBottom
