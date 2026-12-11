namespace ExileWorth.Windows;

/// <summary>
/// An in-panel menu of choices, such as which sellers a price check counts or
/// which league it uses, so choosing one never takes keyboard focus from the game.
/// </summary>
internal sealed class OptionPicker : Control
{
    private int hover = -1;
    private string? selected;
    private int RowHeight => this.Px(28);
    private readonly int width;

    /// <summary>The rows offered, in order. Set before the picker is shown.</summary>
    public (string Label, string Id)[] Options { get; set; } = [];

    public OptionPicker(string name, int width = 212)
    {
        this.width = width;
        SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer |
            ControlStyles.ResizeRedraw | ControlStyles.UserPaint, true);
        Visible = false;
        TabStop = false;
        AccessibleRole = AccessibleRole.MenuPopup;
        AccessibleName = name;
    }

    public event Action<string>? Chosen;

    public void Toggle(Point at, string current)
    {
        if (Visible) { Visible = false; return; }
        selected = current;
        hover = -1;
        Bounds = new Rectangle(at, new Size(this.Px(width), Options.Length * RowHeight + this.Px(8)));
        Visible = true;
        BringToFront();
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        e.Graphics.Clear(Parent?.BackColor ?? WindowTheme.Overlay);
        WindowTheme.FillRounded(e.Graphics, new Rectangle(0, 0, Width - 1, Height - 1), this.Px(8), WindowTheme.Raised, WindowTheme.BorderStrong);
        int pad = this.Px(4);
        for (int index = 0; index < Options.Length; index++)
        {
            var (label, id) = Options[index];
            var row = new Rectangle(pad, pad + index * RowHeight, Width - pad * 2, RowHeight);
            bool active = selected == id;
            if (index == hover || active)
                WindowTheme.FillRounded(e.Graphics, row, this.Px(5), index == hover ? WindowTheme.AccentFill : WindowTheme.Hover);
            var text = Rectangle.Inflate(row, -this.Px(8), 0);
            WindowTheme.Text(e.Graphics, label, WindowTheme.Sans(9f), text, active ? WindowTheme.AccentSoftText : WindowTheme.Body);
            if (active) WindowTheme.Text(e.Graphics, "✓", WindowTheme.Sans(9f), text, WindowTheme.AccentText,
                TextFormatFlags.VerticalCenter | TextFormatFlags.Right);
        }
    }

    private int IndexAt(Point point)
    {
        int pad = this.Px(4);
        if (point.X < pad || point.X >= Width - pad || point.Y < pad) return -1;
        int index = (point.Y - pad) / RowHeight;
        return index < Options.Length ? index : -1;
    }

    protected override void OnMouseMove(MouseEventArgs e)
    {
        base.OnMouseMove(e);
        int index = IndexAt(e.Location);
        Cursor = index >= 0 ? Cursors.Hand : Cursors.Default;
        if (hover != index) { hover = index; Invalidate(); }
    }

    protected override void OnMouseLeave(EventArgs e)
    {
        base.OnMouseLeave(e);
        hover = -1;
        Invalidate();
    }

    protected override void OnMouseUp(MouseEventArgs e)
    {
        base.OnMouseUp(e);
        int index = IndexAt(e.Location);
        if (e.Button != MouseButtons.Left || index < 0) return;
        Visible = false;
        Chosen?.Invoke(Options[index].Id);
    }
}
