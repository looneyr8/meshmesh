package org.meshmesh.app.link

import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertSame
import org.junit.Assert.fail
import org.junit.Test
import java.io.IOException

class BleRetryTest {
    @Test fun droppedLinkIsOpenedAgain() = runBlocking {
        var calls = 0
        assertEquals("link", againIfDropped(3, 1) { if (++calls < 3) throw DroppedException(IOException("133")); "link" })
        assertEquals(3, calls)
    }

    @Test fun thirdDropGivesItsReason() = runBlocking {
        var calls = 0
        val reason = IOException("133")
        try { againIfDropped(3, 1) { calls++; throw DroppedException(reason) }; fail() } catch (e: IOException) { assertSame(reason, e) }
        assertEquals(3, calls)
    }

    @Test fun otherErrorsAreNotRetried() = runBlocking {
        var calls = 0
        try { againIfDropped(3, 1) { calls++; throw IOException("no service") }; fail() } catch (e: IOException) { assertEquals("no service", e.message) }
        assertEquals(1, calls)
    }
}
